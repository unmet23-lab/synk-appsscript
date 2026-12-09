'use strict';
// SHIFT 0일 · 10일 · 30일 고속 수집 · 판정 엔진(Wave 2B) 시험. 임시 폴더에서만 쓰고 바깥 웹을 열지 않는다. 주소와 사례는 지어낸 값이다.
// 정본: docs/오리진/SHIFT_수집판정_설계.md
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 뿌리 = path.resolve(__dirname, '..');
const 적 = require('../tools/SHIFT적재분류.js');
const 만 = require('../tools/SHIFT만기추적.js');
const 적재도구 = path.join(뿌리, 'tools', 'SHIFT적재분류.js');
const 만기도구 = path.join(뿌리, 'tools', 'SHIFT만기추적.js');

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-shift-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const 읽기 = (폴더, 이름) => 적.줄읽기(path.join(폴더, 이름));
/** 실제 .gitignore를 그대로 복사한 임시 저장소에서 git check-ignore를 묻는다(실제 저장소의 기록 경로를 자식 명령 인자로 넘기지 않게). */
function 무시검사(t) {
  const 저장소 = 임시(t);
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: 저장소 }).status, 0, 'git init');
  fs.copyFileSync(path.join(뿌리, '.gitignore'), path.join(저장소, '.gitignore'));
  return (f) => spawnSync('git', ['check-ignore', '-q', f], { cwd: 저장소 }).status === 0;
}
const 등록id = (r) => r.사건.signals.filter((e) => e.ev === 'registered').map((e) => e.signal_id);
const 기회ids = (r) => r.사건.opportunities.filter((e) => e.ev === 'created').map((e) => e.opportunity_id);

const 병목 = { 누가: '1인 사장님', 막힌곳: '손', 과업: '숏폼 제작' };
function 증거줄(조직, 옵션 = {}) {
  return { 종류: '병목', ...병목, ...(옵션.병목 || {}), 사건: { 조직, 작성자: `${조직}-사장`, 플랫폼: 옵션.플랫폼 || '네이버 카페', 확인: true, url: `https://cafe.example.com/${조직}`, 날짜: '2026-10-20', 내용: '숏폼 하나 만드는 데 세 시간', ...(옵션.사건 || {}) } };
}
function 돌파줄(n, 옵션 = {}) {
  return {
    종류: '신호', 제목: `숏폼 자동 편집 모델 ${n}`, url: `https://maker${n}.example.com/launch`, 제작사: `메이커${n}`, first_published_at: '2026-11-01',
    discovered_at: '2026-11-01', 유형: '기술 돌파', 기술돌파: '재현 통과', 재현근거: { 하네스: '숏폼 골든 과제', 시간: { 전: 180, 후: 40 } },
    병목, 출처: 'X 실시간', pred_d10_survive: 0.7, pred_experiment_pass: 0.6, ...옵션,
  };
}
function 신제품줄(n, 옵션 = {}) {
  return {
    종류: '신호', 제목: `바이럴 AI 데모 ${n}`, url: `https://demo${n}.example.com/`, 제작사: `데모사${n}`, first_published_at: '2026-11-01',
    discovered_at: '2026-11-01', 유형: '신제품', 출처: '레딧', 프록시: { 별: 1200, 조회수: 50000 }, ...옵션,
  };
}
async function 급행준비(폴더, 날짜 = '2026-11-01', 수 = 1) {
  await 적.적재([증거줄('가게A'), 증거줄('가게B')], { 상태폴더: 폴더, 날짜 });
  const r = await 적.적재(Array.from({ length: 수 }, (_, i) => 돌파줄(i + 1)), { 상태폴더: 폴더, 날짜 });
  return r;
}
const 유효반박 = (판정 = '불성립', 작성자 = '반박AI-1') => ({
  유형: '더 싼 대안', 주장: '캡컷 템플릿으로 충분하다',
  실증: [{ 종류: '대체재 비교', 대체재: '캡컷 프로', 가격: 9900, 소요시간분: 45, 출처: 'https://capcut.example.com/pricing' }],
  반증조건: '같은 과제에서 캡컷 결과물의 블라인드 승률이 40% 미만이면 무너진다', 판정, 작성자,
});
const 통과근거 = () => ({
  실험: { 시작과업수: 10, 승: 6, 무: 0, 사람수정분_실험: 30, 사람수정분_대안: 90 },
  본질잣대: { '단계와 수정 시간 감소': true, '최선 대비 동등 이상 품질': true, '겉포장만 바꾼 것 아님': true, '다음 제품 자산 축적': true },
  엔터첫손님부서: 'CONTENTS', 바깥손님근거: [{ 조직: '동네 빵집', 날짜: '2026-11-02', url: 'https://bakery.example.com/review' }],
});

/* ── 1. 0번 동결 차단 ──────────────────────────────────────── */

test('동결: AI 집사 기기 · AI 작업 책상 · AI 의자 신호는 frozen_drop 흔적만 남고 다른 원장에 오르지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([
    신제품줄(1, { 제목: '거실용 AI 집사 기기 사전 예약', 병목, 우리해법: '집사 기기' }),
    신제품줄(2, { 제목: '높이가 바뀌는 AI 작업 책상' }),
    신제품줄(3, { 제목: '자세를 고쳐 주는 AI 의자' }),
    { 종류: '병목', ...병목, 과업: '숏폼 제작', 사건: { 조직: 'x', 내용: '스마트 책상 크라우드펀딩 후기' } },
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r.요약.동결, 4);
  const sig = 읽기(폴더, 'signals.jsonl');
  assert.equal(sig.length, 4);
  assert.ok(sig.every((e) => e.ev === 'frozen_drop' && e.status === 'frozen_drop' && e.범주 === 'long_term_hardware'));
  assert.equal(읽기(폴더, 'bottlenecks.jsonl').length, 0);
  assert.equal(읽기(폴더, 'opportunities.jsonl').length, 0);
  const q = 적.json읽기(path.join(폴더, 'observation_queue_view.json'));
  assert.equal(q.올림.length + q.제외.length, 0);
  assert.equal(만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-01' }).건수, 0);
});

test('동결: 휴대폰 · PC 음성 대화 소프트웨어는 막지 않고 정상 적재한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1, { 제목: '어르신용 휴대폰 음성 대화 앱, 집사 기기 없이 폰으로' }), 신제품줄(2, { 제목: 'PC 음성 대화 소프트웨어 출시' })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r.요약.동결, 0);
  assert.equal(r.요약.신호새로, 2);
});

test('동결: 숏폼 정책 말이 섞여도 하드웨어 신호면 정책 경보에 오르지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1, { 유형: '숏폼 정책', 플랫폼: '틱톡', 제목: '틱톡 AI 슬롭 정책과 AI 집사 기기 광고' })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(읽기(폴더, 'policy_alerts.jsonl').length, 0);
});

/* ── 2. 묶음키 · 이해관계자 · 2축 등급 ─────────────────────── */

test('정규URL: 추적 꼬리 · www · 끝 빗금 · 조각을 걷어 같은 주소로 본다', () => {
  assert.equal(적.정규URL('https://www.Example.com/a/?utm_source=x&b=2#top'), 'example.com/a?b=2');
  assert.equal(적.정규URL('http://example.com/a?b=2&fbclid=1'), 'example.com/a?b=2');
});

test('묶음키: 100회 바이럴 전재는 신호 1건이고, 전재 속 독립 사용 사건은 병목 증거로 따로 쌓인다', async (t) => {
  const 폴더 = 임시(t);
  const 줄들 = Array.from({ length: 100 }, (_, i) => 신제품줄(1, {
    url: `https://demo1.example.com/?utm_source=share${i}`, 원천id: `x-${i}`, 병목,
    사용사건: i < 3 ? [{ 조직: `구매자${i}`, 작성자: `구매자${i}`, 플랫폼: '스마트스토어', 날짜: '2026-11-02', 내용: '직접 써 봤다' }] : [],
  }));
  const r = await 적.적재(줄들, { 상태폴더: 폴더, 날짜: '2026-11-02' });
  assert.equal(r.요약.신호새로, 1);
  assert.equal(r.요약.전재묶음, 99);
  const v = 적.뷰짓기(폴더);
  const s = [...v.신호.values()][0];
  assert.equal(s.전재수, 99);
  const b = [...v.병목.values()][0];
  assert.equal(b.증거요약.독립사건수, 3);
  assert.equal(b.등급.수요, 3, '같은 장터의 서로 다른 구매자 3명은 3곳');
});

test('2축 등급: 이해관계자(제작자 · 투자자 · 협찬)는 수요 근거에서 빠진다', () => {
  const g = 적.수요등급([
    { event_key: 'a', 조직: '제작사', 확인: true, stakeholder: true },
    { event_key: 'b', 조직: '투자사', 확인: true, stakeholder: true },
    { event_key: 'c', 조직: '가게1', 확인: true },
  ]);
  assert.equal(g.수요, 1);
  assert.equal(g.이해관계자제외, 2);
  assert.equal(적.이해관계자인가({ 내용: '#광고 이 도구 정말 좋아요' }), true);
  assert.equal(적.이해관계자인가({ 작성자역할: '투자자' }), true);
});

test('2축 등급: 엔터 내부 실측만이면 상한 2, 엔터 1 + 외부 1은 2, 외부 3곳은 3, 로그인 벽만은 1, 한 사람 교차 게시는 1건', async (t) => {
  const 엔터 = (부서) => ({ event_key: 부서, 출처구분: '엔터', 부서, 확인: true });
  assert.equal(적.수요등급([엔터('CONTENTS'), 엔터('MARKETING'), 엔터('ARTIST'), 엔터('LIFE')]).수요, 2);
  assert.equal(적.수요등급([엔터('CONTENTS')]).수요, 1);
  assert.equal(적.수요등급([엔터('CONTENTS'), { event_key: 'x', 조직: '가게', 확인: true }]).수요, 2);
  assert.equal(적.수요등급(['a', 'b', 'c'].map((o) => ({ event_key: o, 조직: o, 확인: true }))).수요, 3);
  assert.equal(적.수요등급(['a', 'b', 'c'].map((o) => ({ event_key: o, 조직: o, 확인: false }))).수요, 1, '로그인 벽 미확인은 확인 전 상한 1');
  assert.equal(적.수요등급([]).수요, 0);
  const 폴더 = 임시(t);
  const 같은사람 = ['네이버 카페', '인스타', '스레드'].map((p) => 증거줄('가게A', { 플랫폼: p }));
  await 적.적재(같은사람, { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const b = [...적.뷰짓기(폴더).병목.values()][0];
  assert.equal(b.증거요약.독립사건수, 1);
  assert.equal(b.등급.수요, 1);
});

test('통제 어휘: 사전에 없는 과업은 병목을 열지 않고 제안으로만 남는다, 누가 Enum 밖은 거절', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([
    증거줄('가게A', { 병목: { 과업: '우주선 조립' } }),
    증거줄('가게B', { 병목: { 누가: '외계인' } }),
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r.요약.병목새로, 0);
  assert.equal(r.요약.과업제안, 1);
  assert.equal(r.요약.거절.length, 2);
  assert.equal(적.뷰짓기(폴더).제안[0].과업, '우주선 조립');
});

/* ── 3. 출시 시계 vs 관측 시계 · 0일 예측 ──────────────────── */

test('관측 시계: 지연 발견 스냅샷은 해당 구간 미측정 + 발견일 +7/+21 창, D25 발견도 D30 예약이 선다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([
    신제품줄(1, { first_published_at: '2026-10-07', discovered_at: '2026-11-01' }),
    신제품줄(2, { first_published_at: '2026-10-30', discovered_at: '2026-11-01' }),
    신제품줄(3, { first_published_at: '2026-10-07', discovered_at: '2026-11-01', 패키지: { registry: 'npm', name: 'some-mcp' } }),
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 신호 = [...적.뷰짓기(폴더).신호.values()];
  const s1 = 신호.find((s) => s.제목.endsWith('1'));
  assert.equal(s1.관측창.지연발견, true);
  assert.equal(s1.관측창.미측정구간.표기, '해당 구간 미측정');
  assert.equal(s1.관측창.d10_due, '2026-11-08');
  assert.equal(s1.관측창.d30_due, '2026-11-22');
  const s2 = 신호.find((s) => s.제목.endsWith('2'));
  assert.equal(s2.관측창.지연발견, false);
  assert.equal(s2.관측창.d10_due, '2026-11-09');
  const s3 = 신호.find((s) => s.제목.endsWith('3'));
  assert.equal(s3.관측창.지표종류, '시계열');
  assert.equal(s3.관측창.d10_due, '2026-10-17', '과거 조회 가능한 시계열은 최초 공개일 기준 소급');
  assert.equal(s3.d0_baseline.공개조회.상태, '측정 불가', '기본은 네트워크를 열지 않는다');
});

test('0일 예측 선기록: pred_d10_survive · pred_experiment_pass를 박제하고 범위 밖 값은 지어내지 않고 비운다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1, { pred_d10_survive: 0.3, pred_experiment_pass: 0.1 }), 신제품줄(2, { pred_d10_survive: 1.5 })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 신호 = [...적.뷰짓기(폴더).신호.values()];
  const a = 신호.find((s) => s.제목.endsWith('1'));
  assert.equal(a.pred_d10_survive, 0.3);
  assert.equal(a.pred_experiment_pass, 0.1);
  assert.equal(신호.find((s) => s.제목.endsWith('2')).pred_d10_survive, null);
});

/* ── 4. 0일 삼원화 ─────────────────────────────────────────── */

test('삼원화 ① 당일 숏폼 정책 경보: 10일 대기 없이 당일 점검 과제로 직행하고 D10 · D30 후속도 잡힌다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([{ 종류: '신호', 유형: '숏폼 정책', 플랫폼: '유튜브 쇼츠', 제목: '유튜브 쇼츠 AI 슬롭 수익화 정책 변경', url: 'https://blog.youtube.example/policy', 공식: true }], { 상태폴더: 폴더, 날짜: '2026-11-03' });
  const a = 읽기(폴더, 'policy_alerts.jsonl');
  assert.equal(a.length, 1);
  assert.equal(a[0].날짜, '2026-11-03');
  assert.match(a[0].과제, /당일 점검/);
  assert.deepEqual(a[0].후속, ['D10', 'D30']);
  const s = [...적.뷰짓기(폴더).신호.values()][0];
  assert.equal(s.경로, '정책 경보');
  assert.ok(s.관측창.d10_due && s.관측창.d30_due);
});

test('삼원화 ② 0일 급행: 수요 2+ 병목 × 재현 통과 돌파는 당일 저비용 비교 실험으로 직행(반박 병행 표시)', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  assert.equal(r.요약.급행실험, 1);
  const o = [...적.뷰짓기(폴더).기회.values()][0];
  assert.equal(o.상태, '저비용 비교 실험');
  assert.equal(o.급행, true);
  assert.equal(o.반박병행, true);
  assert.equal(o.기획전반박필수, true);
  assert.equal(o.실험시작일, '2026-11-01');
});

test('삼원화 ② 급행: 재현 근거 없는 「재현 통과」는 주장으로 낮아져 급행이 아니라 거품 검증으로 간다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A'), 증거줄('가게B')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 적.적재([돌파줄(1, { 재현근거: null })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r.요약.급행실험, 0);
  const s = [...적.뷰짓기(폴더).신호.values()][0];
  assert.equal(s.기술돌파, '주장');
  assert.equal(s.경로, '거품 검증');
});

test('삼원화 ② 급행: 동시 실험 2건 상한을 지키고 셋째는 관찰에서 대기한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더, '2026-11-01', 3);
  assert.equal(r.요약.급행실험, 2);
  assert.equal(r.요약.급행대기, 1);
  const 상태들 = [...적.뷰짓기(폴더).기회.values()].map((o) => o.상태).sort();
  assert.deepEqual(상태들, ['관찰', '저비용 비교 실험', '저비용 비교 실험']);
});

test('삼원화 ③ 거품 검증: 병목 미검증 신제품은 기획 차단 + D0 프록시 기준값 박제 + 관찰 대기열', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1, { 프록시: { 별: 1200, 내려받기: '로그인 필요' } })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const v = 적.뷰짓기(폴더);
  const s = [...v.신호.values()][0];
  assert.equal(s.경로, '거품 검증');
  assert.equal(s.기획차단, true);
  assert.equal(s.d0_baseline.값.별, 1200);
  assert.equal(s.d0_baseline.값.내려받기, '측정 불가');
  assert.equal(v.대기열.올림.length, 1);
  assert.equal(v.기회.size, 0);
});

test('삼원화 ③ 관찰 대기열 상한 30건: 밀려난 건도 원천 ID와 제외 이유를 남기고 만기 점검에서 빠진다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재(Array.from({ length: 35 }, (_, i) => 신제품줄(i + 1, { 원천id: `src-${i + 1}`, discovered_at: `2026-11-${String(1 + (i % 5)).padStart(2, '0')}`, first_published_at: `2026-11-${String(1 + (i % 5)).padStart(2, '0')}` })), { 상태폴더: 폴더, 날짜: '2026-11-05' });
  const q = 적.json읽기(path.join(폴더, 'observation_queue_view.json'));
  assert.equal(q.올림.length, 30);
  assert.equal(q.제외.length, 5);
  assert.ok(q.제외.every((x) => x.원천id && /30건 상한/.test(x.제외이유)));
  const r = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-30' });
  assert.equal(r.처리.length, 30, '밀려난 5건은 D10 점검을 돌지 않는다');
});

test('마른 실행은 원장 파일을 하나도 만들지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1), 증거줄('가게A')], { 상태폴더: 폴더, 날짜: '2026-11-01', 마른: true });
  assert.equal(r.요약.신호새로, 1);
  assert.deepEqual(fs.readdirSync(폴더), []);
});

/* ── 5. D10 · D30 멱등 만기 추적 ──────────────────────────── */

test('시계열 비율: D7~D10 평균 / D1~D3 중앙값, 값이 모자라면 측정 불가', () => {
  const 일별 = [0, 100, 80, 120, 0, 0, 0, 60, 50, 40, 50];
  const r = 만.시계열비율(일별, '2026-11-01');
  assert.equal(r.상태, '측정됨');
  assert.equal(r.D1_D3중앙, 100);
  assert.equal(r.비율, 0.5);
  assert.equal(r.통과, true);
  assert.equal(만.시계열비율([0, 1, 2], '2026-11-01').상태, '측정 불가');
  assert.equal(만.시계열비율([0, 0, 0, 0, 0, 0, 0, 5, 5], '2026-11-01').상태, '측정 불가');
});

test('멱등 만기: 서버가 멈췄다 돌아와도 밀린 D10 · D30을 한 번씩만 처리하고 다시 돌려도 중복 0건', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1), 신제품줄(2)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 미리 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-05' });
  assert.equal(미리.처리.length, 4);
  assert.equal(읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'check').length, 0, '--실행 없이는 쓰지 않는다');
  const r1 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-05', 실행: true });
  assert.equal(r1.처리.length, 4);
  const r2 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-05', 실행: true });
  const r3 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-20', 실행: true });
  assert.equal(r2.처리.length + r3.처리.length, 0);
  const 체크 = 읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'check');
  assert.equal(체크.length, 4);
  assert.equal(new Set(체크.map((e) => e.key)).size, 4);
});

test('멱등 만기: due가 안 된 회차는 건드리지 않고, 날이 지나면 그 회차만 처리한다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal((await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-10', 실행: true })).처리.length, 0);
  const a = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true });
  assert.deepEqual(a.처리.map((p) => p.회차), ['D10']);
  const b = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-01', 실행: true });
  assert.deepEqual(b.처리.map((p) => p.회차), ['D30']);
});

test('판정: 무응답 · 로그인 벽은 관측 불가 → D30 자동 보관, 서랍행은 이탈 확인 때만, 생존은 통과 종류 2개 이상(실무 정착 2배 가중은 우선순위점수에만)', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 적.적재([신제품줄(1), 신제품줄(2), 신제품줄(3, { 병목 }), 신제품줄(4), 신제품줄(5)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [s1, s2, s3, s4, s5] = 등록id(r);
  const 관측 = new Map([
    [s2, { 로그인벽: true }],
    [s3, { 독립2차글: 7, 부정: { 해지: true } }],
    [s4, { 실무정착: 2, 독립2차글: 6 }],
    [s5, { 실무정착: 3 }],
  ]);
  const d10 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측 });
  const 결과 = Object.fromEntries(d10.처리.map((p) => [p.signal_id, p.결과]));
  assert.equal(결과[s1], '관측 불가');
  assert.equal(결과[s2], '관측 불가');
  assert.equal(결과[s3], '서랍행');
  assert.equal(결과[s4], '생존 후보');
  assert.equal(결과[s5], '기준 미달', '[검수 P1-12] 실무 정착 1종만 통과하면 가중치 2여도 생존 후보가 아니다');
  await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-01', 실행: true, 관측 });
  const v = 적.뷰짓기(폴더);
  assert.equal(v.신호.get(s1).최종, '관측 불가');
  assert.equal(v.신호.get(s1).점검.D30.보관, true);
  const b = [...v.병목.values()][0];
  assert.equal(b.상태, '열림', '경쟁 신호 서랍행이어도 병목은 열림');
  assert.ok(b.교훈.length >= 1);
});

test('공개 프록시 어댑터: 주입한 fetch로 npm 시계열을 박제하고, 실패하면 숫자 대신 측정 불가', async (t) => {
  const 폴더 = 임시(t);
  const 일별 = Array.from({ length: 11 }, (_, i) => ({ day: `2026-11-${String(1 + i).padStart(2, '0')}`, downloads: i === 0 ? 0 : i <= 3 ? 100 : 70 }));
  const 부른주소 = [];
  const 가짜fetch = async (u) => { 부른주소.push(u); return { ok: true, status: 200, json: async () => ({ downloads: 일별 }) }; };
  const r = await 적.적재([신제품줄(1, { 패키지: { registry: 'npm', name: 'shorts-mcp' } })], { 상태폴더: 폴더, 날짜: '2026-11-01', fetch: 가짜fetch });
  const sid = 등록id(r)[0];
  const 점 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: 가짜fetch, 관측: new Map([[sid, { 독립2차글: 6 }]]) });
  assert.ok(부른주소.every((u) => u.startsWith('https://api.npmjs.org/downloads/range/')));
  assert.equal(점.처리[0].결과, '생존 후보');
  const 체크 = 읽기(폴더, 'signals.jsonl').find((e) => e.ev === 'check');
  assert.equal(체크.프록시.시계열유지.값, 0.7);
  const 실패 = await 적.공개조회({ registry: 'npm', name: 'x' }, { 부터: '2026-11-01', 까지: '2026-11-11', fetch: async () => { throw new Error('offline'); } });
  assert.equal(실패.상태, '측정 불가');
  assert.equal(실패.일별, null);
  const 벽 = await 적.공개조회({ registry: 'pypi', name: 'x' }, { fetch: async () => ({ ok: false, status: 403 }) });
  assert.match(벽.까닭, /로그인 벽/);
});

/* ── 6. 실증 강제 적대적 반박 ──────────────────────────────── */

test('반박 게이트: 실증 없는 일반론은 INVALID_GENERIC_REBUTTAL로 거절한다', () => {
  const r = 만.반박검증({ 유형: '빅테크 흡수', 주장: '빅테크가 만들 수 있음', 반증조건: '빅테크가 안 만들면', 판정: '성립' });
  assert.equal(r.유효, false);
  assert.equal(r.코드, 'INVALID_GENERIC_REBUTTAL');
  const 가짜실증 = 만.반박검증({ 유형: '빅테크 흡수', 실증: [{ 종류: '실패 원문', url: '없음' }], 반증조건: '조건 있음', 판정: '성립' });
  assert.equal(가짜실증.코드, 'INVALID_GENERIC_REBUTTAL');
});

test('반박 게이트: 3종 실증 각각 통과, 원가 역산 산수가 틀리면 무효, 반증 조건 · 찾아본 범위 필수', () => {
  assert.equal(만.반박검증(유효반박()).유효, true);
  assert.equal(만.반박검증({ 유형: '유지 실패', 실증: [{ 종류: '실패 원문', url: 'https://reddit.example.com/r/x/1', 날짜: '2026-11-02' }], 반증조건: '30일 뒤 재사용 글이 5건 넘으면', 판정: '불성립' }).유효, true);
  const 원가 = { 유형: '과대광고', 실증: [{ 종류: '원가 역산', api: '영상 API', 단가: 0.05, 단위: '초', 건당사용량: 60, 건당원가: 3 }], 반증조건: '건당 원가가 1달러 아래로 내려가면', 판정: '성립' };
  assert.equal(만.반박검증(원가).유효, true);
  assert.equal(만.반박검증({ ...원가, 실증: [{ ...원가.실증[0], 건당원가: 0.5 }] }).코드, 'INVALID_GENERIC_REBUTTAL');
  assert.equal(만.반박검증({ ...유효반박(), 반증조건: '' }).코드, 'INVALID_NO_FALSIFIER');
  assert.equal(만.반박검증({ ...유효반박(), 판정: '못 찾음' }).코드, 'INVALID_SCOPE');
  assert.equal(만.반박검증({ ...유효반박(), 유형: '그냥 별로' }).코드, 'INVALID_TYPE');
  assert.equal(만.반박검증({ ...유효반박(), 판정: '성립' }).반박.기각권고, true);
});

test('반박 CLI: 일반론은 종료 2로 거절되고 무효 기록만 남는다', async (t) => {
  const 폴더 = 임시(t);
  await 급행준비(폴더);
  const id = [...적.뷰짓기(폴더).기회.keys()][0];
  const p = spawnSync(process.execPath, [만기도구, '반박', '--기회', id, '--입력', JSON.stringify({ 유형: '빅테크 흡수', 주장: '빅테크가 만들 수 있음', 반증조건: '안 만들면', 판정: '성립' }), '--상태폴더', 폴더], { encoding: 'utf8' });
  assert.equal(p.status, 2, p.stderr);
  assert.match(p.stderr, /INVALID_GENERIC_REBUTTAL/);
  const o = 적.뷰짓기(폴더).기회.get(id);
  assert.equal(o.반박.length, 0);
  assert.equal(o.무효반박, 1);
});

/* ── 7. 4상태 전이 ─────────────────────────────────────────── */

test('전이 관찰 → 실험(10일 경로): D10 생존 + 실증 반박(불성립)이 있어야 하고 없으면 거절', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 적.적재([신제품줄(1, { 병목, 우리해법: '솔리오 숏폼 원클릭' })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [oid] = 기회ids(r);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '저비용 비교 실험', 오늘: '2026-11-02' }), (e) => e.code === 'GATE_REFUSED' && /D10/.test(e.message) && /반박/.test(e.message));
  await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측: new Map([[등록id(r)[0], { 독립2차글: 6, 마켓추세: '유지' }]]) });
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박('성립'), 오늘: '2026-11-11' });
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '저비용 비교 실험', 오늘: '2026-11-11' }), /성립 」? ?미해소|미해소/);
  const rb = 적.뷰짓기(폴더).기회.get(oid).반박[0].rebuttal_id;
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: { 해소: rb, 근거: { 실험ID: 'exp-capcut-blind-01', 실측수치: { 값: 30, 단위: '%' }, 반증내용: '같은 과제 블라인드에서 캡컷 승률 30%로 반증 조건 확인' } }, 오늘: '2026-11-11' });
  const ok = 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '저비용 비교 실험', 오늘: '2026-11-11' });
  assert.equal(ok.경로, '10일 승격');
});

test('전이: 동시 저비용 비교 실험 2건 상한을 전이 명령에서도 강제한다', async (t) => {
  const 폴더 = 임시(t);
  await 급행준비(폴더, '2026-11-01', 3);
  const 대기 = [...적.뷰짓기(폴더).기회.values()].find((o) => o.상태 === '관찰');
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: 대기.opportunity_id, 상태: '저비용 비교 실험', 오늘: '2026-11-01' }), /상한 2건/);
  const 실험 = [...적.뷰짓기(폴더).기회.values()].find((o) => o.상태 === '저비용 비교 실험');
  만.전이({ 상태폴더: 폴더, 기회: 실험.opportunity_id, 상태: '관찰', 오늘: '2026-11-02' });
  assert.equal(만.전이({ 상태폴더: 폴더, 기회: 대기.opportunity_id, 상태: '저비용 비교 실험', 오늘: '2026-11-02' }).경로, '0일 급행(반박 병행)');
});

test('0일 원천 판 직행 차단: 관찰 · 당일 실험은 제품 기획으로 못 가고 판 다리는 BLOCK_D0_DIRECT', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r0 = await 적.적재([신제품줄(9, { 병목, 우리해법: '모티프 기억' })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: 기회ids(r0)[0], 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-01' }), /0일 원천 직행 차단/);
  const r = await 적.적재([증거줄('가게B'), 돌파줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-01' });
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-01' }), /당일/);
  assert.throws(() => 만.판다리(적.뷰짓기(폴더), oid), (e) => e.code === 'BLOCK_D0_DIRECT');
  assert.equal(fs.existsSync(path.join(폴더, '판다리')), false);
});

test('전이 실험 → 제품 기획: 시작 과업 전체 분모 승률 · 수정 시간 · 반박 완료 · 본질 잣대 4개 · 엔터 첫 손님 + 바깥 근거', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  const 시도 = (근거) => () => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거, 오늘: '2026-11-06' });
  assert.throws(시도(통과근거()), /반박 완료/, '반박 없이는 못 간다');
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  assert.throws(시도({ ...근, 실험: { ...근.실험, 시작과업수: 14 } }), /승률 42\.9%/, '끝낸 과업만이 아니라 시작한 과업 전체가 분모');
  assert.throws(시도({ ...근, 실험: { ...근.실험, 사람수정분_실험: 60 } }), /수정 시간 비율/);
  assert.throws(시도({ ...근, 본질잣대: { ...근.본질잣대, '다음 제품 자산 축적': false } }), /본질 기각 잣대/);
  assert.throws(시도({ ...근, 엔터첫손님부서: 'SHIFT' }), /엔터 첫 손님/);
  assert.throws(시도({ ...근, 바깥손님근거: [] }), /바깥 손님/);
  const ok = 시도(근)();
  assert.equal(ok.으로, '제품 기획');
  assert.deepEqual(ok.판다리.명령.slice(0, 4), ['node', 'tools/오리진판.js', '새로', 'SHIFT']);
  assert.match(ok.판다리.명령[4], /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/);
  assert.equal(ok.판다리.유호님결정, '대기');
  assert.ok(fs.existsSync(path.join(폴더, '판다리', `${oid}.json`)));
  const b = 만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-06' });
  assert.equal(b.유호님결정필요.length, 1);
  assert.match(b.유호님결정필요[0].다음행동, /제품 기획 승격/);
});

test('전이 → 기각: 구조화 reopen_trigger 필수, 점검이 새 돌파 수치와 자동 대조해 재개 후보로 올린다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '기각', 근거: { 사유: '비교 실험 실패' }, 오늘: '2026-11-08' }), /reopen_trigger/);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '기각', 근거: { 사유: '비교 실험 실패', reopen_trigger: { metric: '완성품당 비용', operator: '약간', threshold: 500, unit: '원' } }, 오늘: '2026-11-08' }), /operator/);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '기각', 근거: { 사유: '경쟁 제품 해지', reopen_trigger: { metric: 'm', operator: '<', threshold: 1, unit: 'u' } }, 오늘: '2026-11-08' }), /기각 사유/);
  만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '기각', 근거: { 사유: '비교 실험 실패', reopen_trigger: { metric: '완성품당 비용', operator: '<=', threshold: 500, unit: '원' } }, 오늘: '2026-11-08' });
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '관찰', 오늘: '2026-11-09' }), /재개 후보/);
  await 적.적재([
    신제품줄(50, { 유형: '기술 돌파', 돌파수치: [{ metric: '완성품당 비용', value: 800, unit: '원' }] }),
    신제품줄(51, { 유형: '기술 돌파', 돌파수치: [{ metric: '완성품당 비용', value: 450, unit: '원' }], discovered_at: '2026-11-10', first_published_at: '2026-11-10' }),
  ], { 상태폴더: 폴더, 날짜: '2026-11-10' });
  const p = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-10', 실행: true });
  assert.equal(p.재개후보.length, 1);
  assert.equal(p.재개후보[0].값.value, 450);
  assert.equal((await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-10', 실행: true })).재개후보.length, 0, '재개 대조도 멱등');
  assert.equal(만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '관찰', 오늘: '2026-11-10' }).경로, '재개');
});

test('실험 TTL: 10일 지난 저비용 비교 실험을 한 번만 표시한다', async (t) => {
  const 폴더 = 임시(t);
  await 급행준비(폴더);
  const a = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true });
  const b = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-12', 실행: true });
  assert.equal(a.TTL만료.length, 1);
  assert.equal(b.TTL만료.length, 0);
});

/* ── 8. 베이지안 RSI ───────────────────────────────────────── */

async function RSI판(폴더, 큰출처표본, 작은출처표본 = 1) {
  const 줄 = [];
  for (let i = 0; i < 큰출처표본; i++) 줄.push(신제품줄(100 + i, { 출처: '큰출처', pred_d10_survive: 0.9 }));
  for (let i = 0; i < 작은출처표본; i++) 줄.push(신제품줄(200 + i, { 출처: '동네 사장님 현장', 소규모출처: true, pred_d10_survive: 0.9 }));
  const r = await 적.적재(줄, { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 관측 = new Map(등록id(r).map((id) => [id, { 독립2차글: 6, 마켓추세: '유지' }]));
  return 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측 });
}

test('RSI: 표본 8건 미만 출처는 가중치를 바꾸지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await RSI판(폴더, 7, 0);
  const r = 만.rsi({ 상태폴더: 폴더, 실행: true });
  assert.equal(r.출처.큰출처.표본, 7);
  assert.equal(r.출처.큰출처.가중치, 1);
  assert.match(r.출처.큰출처.메모, /최소 8건/);
});

test('RSI: 8건 이상이면 Beta(2,2) 사후의 절대 목표로 움직이되 회당 ±10% 상한, 소규모 출처 15%는 탐색할당비율로만 보호, 동결 범주는 불변', async (t) => {
  const 폴더 = 임시(t);
  적.json쓰기(path.join(폴더, 'rsi_weights.json'), {
    출처: { 큰출처: { 가중치: 10 }, '동네 사장님 현장': { 가중치: 0.5, 소규모: true } },
    범주: { frozen_drop: { 가중치: 0.7, 잠금: true } }, 반박AI: {}, 마지막실행: { D10판정수: 0 },
  });
  await RSI판(폴더, 10, 1);
  const w = 적.json읽기(path.join(폴더, 'rsi_weights.json'));
  assert.equal(w.출처.큰출처.표본, 10);
  assert.ok(Math.abs(w.출처.큰출처.사후평균 - 12 / 14) < 1e-9);
  assert.ok(Math.abs(w.출처.큰출처.목표 - 12 / 7) < 1e-9, '[검수 P1-14] 목표는 이전에 곱하지 않은 절대 기준 1.0 × 사후/0.5 = 1.714');
  assert.ok(Math.abs(w.출처.큰출처.가중치 - 9) < 1e-9, '이전 10에서 -10% 상한으로 9(복리로 17.1이 되지 않는다)');
  assert.equal(w.출처['동네 사장님 현장'].가중치, 0.5, '[검수 P2-3] 표본 8건 미만 소규모 출처의 저장 가중치는 그대로');
  assert.ok(Math.abs(w.출처['동네 사장님 현장'].탐색할당비율 - 0.15) < 1e-9, '소규모 출처 탐색 몫 15%는 따로 낸다');
  assert.ok(Math.abs(w.출처.큰출처.탐색할당비율 - 0.85) < 1e-9);
  assert.deepEqual(w.범주.frozen_drop, { 가중치: 0.7, 잠금: true });
  assert.equal(읽기(폴더, 'rsi.jsonl').length, 1, '점검이 D10 판정 3건마다 RSI를 스스로 돌렸다');
});

test('RSI 박자: 마지막 실행 뒤 D10 판정이 3건 미만이면 점검이 RSI를 돌리지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1), 신제품줄(2)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true });
  assert.equal(r.rsi, null);
  assert.equal(읽기(폴더, 'rsi.jsonl').length, 0);
  await 적.적재([신제품줄(3)], { 상태폴더: 폴더, 날짜: '2026-11-02' });
  const r2 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-12', 실행: true });
  assert.ok(r2.rsi?.적용);
});

/* ── 9. 하루 3건 브리핑 ────────────────────────────────────── */

test('브리핑: 하루 3건 상한 + 당일 정책 · 메이저 출시 긴급 1건 예외, 보고와 유호님 결정 필요를 갈라 적는다', async (t) => {
  const 폴더 = 임시(t);
  await 급행준비(폴더, '2026-11-01', 2);
  await 적.적재([
    { 종류: '신호', 유형: '숏폼 정책', 플랫폼: '틱톡', 제목: '틱톡 AI 생성 라벨 정책', url: 'https://tiktok.example.com/p1', 공식: true },
    { 종류: '신호', 유형: '숏폼 정책', 플랫폼: '인스타 릴스', 제목: '릴스 노출 정책 변경', url: 'https://ig.example.com/p2', 공식: true },
    { 종류: '신호', 유형: '메이저 모델 출시', 제목: '새 영상 모델 출시', url: 'https://lab.example.com/m' },
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const b = 만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-01' });
  assert.equal(b.긴급예외, 1);
  assert.equal(b.건수, 4, '3건 + 긴급 1건');
  assert.equal(b.항목.filter((x) => !x.긴급).length, 3);
  assert.ok(b.남김 >= 1);
  assert.ok(b.항목.every((x) => ['보고(실험 자율)', '유호님 결정 필요'].includes(x.구분)));
  assert.equal(b.보고.length + b.유호님결정필요.length, b.건수);
  const 글 = 만.브리핑글(b);
  assert.match(글, /보고\(실험은 오리진 자율\)/);
  assert.match(글, /\[긴급\]/);
  assert.equal(만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-02' }).긴급예외, 0, '다음 날에는 긴급이 아니다');
});

/* ── 10. CLI · 원장 자리 ───────────────────────────────────── */

test('CLI: 적재 → 상태 --json → 점검 → 브리핑 --json이 격리 폴더에서 종료 0, 원장 셋은 파일이 갈린다', async (t) => {
  const 폴더 = 임시(t);
  const 입력 = path.join(폴더, '..', `shift-in-${process.pid}-${Date.now()}.jsonl`);
  t.after(() => fs.rmSync(입력, { force: true }));
  fs.writeFileSync(입력, [증거줄('가게A'), 증거줄('가게B'), 돌파줄(1), 신제품줄(2), 신제품줄(3, { 제목: 'AI 집사 기기' })].map((x) => JSON.stringify(x)).join('\n') + '\n{깨진 줄\n');
  const 돌려 = (도구, args) => spawnSync(process.execPath, [도구, ...args, '--상태폴더', 폴더], { encoding: 'utf8' });
  const a = 돌려(적재도구, ['적재', '--입력', 입력, '--날짜', '2026-11-01', '--json']);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(JSON.parse(a.stdout).요약.깨진줄, 1);
  const s = 돌려(적재도구, ['상태', '--json']);
  assert.equal(s.status, 0, s.stderr);
  const 상태 = JSON.parse(s.stdout);
  assert.equal(상태.동결, 1);
  assert.equal(상태.신호.전체, 2);
  assert.equal(상태.기회.상태별['저비용 비교 실험'], 1);
  for (const f of ['signals.jsonl', 'signals_view.json', 'bottlenecks.jsonl', 'bottlenecks_view.json', 'opportunities.jsonl', 'opportunities_view.json']) assert.ok(fs.existsSync(path.join(폴더, f)), f);
  const 신호id = 읽기(폴더, 'signals.jsonl').filter((e) => e.signal_id).map((e) => e.signal_id);
  assert.ok(신호id.every((id) => id.startsWith('sg_')));
  assert.ok(읽기(폴더, 'bottlenecks.jsonl').every((e) => !e.bottleneck_id || e.bottleneck_id.startsWith('bn_')));
  assert.ok(읽기(폴더, 'opportunities.jsonl').every((e) => e.opportunity_id.startsWith('op_')));
  const p = 돌려(만기도구, ['점검', '--오늘', '2026-11-11', '--실행', '--json', '--관측없음확정']);
  assert.equal(p.status, 0, p.stderr);
  assert.equal(JSON.parse(p.stdout).처리.length, 2);
  const b = 돌려(만기도구, ['브리핑', '--오늘', '2026-11-11', '--json']);
  assert.equal(b.status, 0, b.stderr);
  assert.ok(JSON.parse(b.stdout).건수 <= 4);
  const 거절 = 돌려(만기도구, ['전이', '--기회', 'op_없음', '--상태', '기각']);
  assert.equal(거절.status, 2);
  assert.equal(fs.existsSync(path.join(폴더, '.shift.lock')), false, '잠금이 남지 않는다');
});

test('원장 자리: 기본 상태 폴더는 수집함/shift_state 아래이고 기존 수집함/*.jsonl과 섞이지 않는다', () => {
  assert.equal(path.relative(뿌리, 적.작업본상태폴더).split(path.sep).join('/'), 'docs/오리진/수집함/shift_state');
  for (const f of Object.values(적.파일)) assert.ok(!['ACADEMY.jsonl', 'ARTIST.jsonl', 'CONTENTS.jsonl', 'LIFE.jsonl', 'MARKETING.jsonl', 'SHIFT.jsonl'].includes(f));
});

/* ── 검수 반영(2026-12-07) 회귀 시험 ─────────────────────────── */

const 모든글 = (폴더) => fs.readdirSync(폴더).filter((f) => /\.(jsonl|json)$/.test(f)).map((f) => fs.readFileSync(path.join(폴더, f), 'utf8')).join('\n');

test('[검수 P1-1] 원장 · 뷰 · --json 정제: 작성자 원문 대신 authorHash, 내용 · 원본 · 메일 · 토큰 없음, 주소는 인증 쿼리를 뗀 안전URL, 동결은 허용 칸만', async (t) => {
  const 폴더 = 임시(t);
  const 비밀 = 'sk-abcdefghijklmnopqrstuvwxyz123456';
  const r = await 적.적재([
    증거줄('가게A', { 사건: { 작성자: '홍길동 사장', 내용: `원문 본문 그대로 secret-body-text 연락 boss@shop.example.com ${비밀}`, url: 'https://cafe.example.com/p?token=TOK123&page=2#frag' } }),
    { ...신제품줄(1, { url: 'https://demo1.example.com/?access_token=TOK456&q=1', 제목: '데모 "원문 인용 문장" 공개' }), 원본메모: 'note', 작성자: '김작가' },
    신제품줄(2, { 제목: 'AI 집사 기기 「그대로 옮긴 인용」 예약 ceo@hw.example.com', url: 'https://hw.example.com/x?sig=SIG789#a', 본문: `하드웨어 원문 본문 ${비밀}` }),
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 글 = 모든글(폴더) + JSON.stringify(r);
  for (const 금지 of ['홍길동', '김작가', 'secret-body-text', 'boss@shop', 'ceo@hw', 비밀, 'TOK123', 'TOK456', 'SIG789', 'frag', '"원본"', '"내용"', '그대로 옮긴 인용', '하드웨어 원문 본문']) {
    assert.ok(!글.includes(금지), `${금지}가 원장 · 뷰 · 결과에 남았다`);
  }
  const 증거 = 읽기(폴더, 'bottlenecks.jsonl').find((e) => e.ev === 'evidence').증거;
  assert.match(증거.authorHash, /^[0-9a-f]{16}$/);
  assert.equal(증거.authorHash, 적.작성자해시('홍길동 사장'));
  assert.equal(증거.url, 'https://cafe.example.com/p?page=2');
  const 동결 = 읽기(폴더, 'signals.jsonl').find((e) => e.ev === 'frozen_drop');
  assert.deepEqual(Object.keys(동결).filter((k) => !['ev', 'status', '범주', '날짜', 'at'].includes(k)).sort(), ['id', 'signal_id', 'url', '동결사유', '동결일', '상태', '제목'].sort());
  assert.equal(동결.상태, '동결 보관');
  assert.equal(동결.url, 'https://hw.example.com/x');
  assert.ok(동결.제목.length <= 120 && !/「|@/.test(동결.제목), 동결.제목);
  // CLI --json도 같은 정제를 거친다
  const 입력 = path.join(폴더, '..', `shift-pii-${process.pid}-${Date.now()}.jsonl`);
  t.after(() => fs.rmSync(입력, { force: true }));
  fs.writeFileSync(입력, JSON.stringify({ 종류: '병목', 누가: '1인 사장님', 막힌곳: '손', 과업: '없는 과업 leak@x.example.com' }) + '\n');
  const p = spawnSync(process.execPath, [적재도구, '적재', '--입력', 입력, '--상태폴더', 폴더, '--날짜', '2026-11-01', '--json'], { encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  assert.ok(!p.stdout.includes('leak@x'), p.stdout);
  // .gitignore가 런타임 원장을 막고 이관 감사표는 남긴다
  const 무시 = 무시검사(t);
  for (const f of ['signals.jsonl', 'bottlenecks.jsonl', 'opportunities.jsonl', 'signals_view.json', 'shift_state.sqlite', 'shift_state.sqlite-wal', 'shift_state.sqlite-shm', '.shift.lock', 'x.tmp', '판다리/op_1.json']) {
    assert.ok(무시(`docs/오리진/수집함/shift_state/${f}`), `${f}는 git이 무시해야 한다`);
  }
  assert.ok(!무시('docs/오리진/수집함/shift_state/이관표_20261207.json'), '이관 감사표는 계속 추적한다');
});

test('[검수 P1-1] 반박 실증은 허용 칸만(유형 · 근거종류 · url · 날짜 · 비교요약 · 단위비용 · 실험ID · 반증조건) 남기고 임의 칸은 버린다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  const 입력 = { ...유효반박('불성립', '반박AI-7 ai7@lab.example.com') };
  입력.실증 = [{ ...입력.실증[0], 출처: 'https://capcut.example.com/pricing?api_key=KEY999#x', 이메일: 'who@x.example.com', 토큰: 'ghp_abcdefghijklmnopqrstuvwxyz0123', 원문: '원문 전체 붙여넣기 rawtext' },
    { 종류: '실패 원문', url: 'https://forum.example.com/t/1?session=S1', 날짜: '2026-10-30', 본문: '실패 원문 그대로 rawfail' }];
  const 결과 = 만.반박({ 상태폴더: 폴더, 기회: oid, 입력, 오늘: '2026-11-02' });
  const 허용 = ['유형', '근거종류', 'url', '날짜', '비교요약', '단위비용', '실험ID', '반증조건'];
  for (const e of 결과.반박.실증) assert.ok(Object.keys(e).every((k) => 허용.includes(k)), JSON.stringify(e));
  assert.deepEqual(결과.반박.실증.map((e) => e.url), ['https://capcut.example.com/pricing', 'https://forum.example.com/t/1']);
  const 글 = 모든글(폴더);
  for (const 금지 of ['KEY999', 'who@x', 'ghp_abc', 'rawtext', 'rawfail', 'ai7@lab', 'S1"']) assert.ok(!글.includes(금지), 금지);
  assert.match(적.뷰짓기(폴더).기회.get(oid).반박[0].authorHash, /^[0-9a-f]{16}$/);
});

test('[검수 P1-9] 오리진원천수집.js 줄(한글 키)과 영문 키 줄을 손실 없이 정규화해 적재 → 만기 점검까지 이어진다', async (t) => {
  const 폴더 = 임시(t);
  const 원천 = require('../tools/수집/오리진원천수집.js');
  const 한글줄 = 원천.줄맞추기({ 제목: 'AI 숏폼 자동 자막 도구', 출처: 'https://tool.example.com/launch?utm_source=x', 대상: '1인 사장님 숏폼', 칭찬: '편집 시간이 준다', 불만: '한글 자막 오류', 지표: '체험 1천 명', 시험: '가게 숏폼 하나' }, { 날짜: '2026-11-01', 부서: 'SHIFT', 수집: 'SHIFT 원천 수집' });
  assert.equal(한글줄.출처, 'https://tool.example.com/launch?utm_source=x');
  const 영문줄 = { title: 'Voice memo to shorts', url: 'https://voice.example.com/p', discovered_at: '2026-11-01', first_published_at: '2026-10-31', source: 'HN' };
  const 정 = 적.입력정규화(한글줄);
  assert.deepEqual([정.제목, 정.url, 정.discovered_at, 정.출처], ['AI 숏폼 자동 자막 도구', 'https://tool.example.com/launch?utm_source=x', '2026-11-01', 'SHIFT 원천 수집']);
  const r = await 적.적재([한글줄, 영문줄], { 상태폴더: 폴더, 날짜: '2026-11-05' });
  assert.equal(r.요약.신호새로, 2, JSON.stringify(r.요약));
  const 신호 = [...적.뷰짓기(폴더).신호.values()];
  const 한 = 신호.find((s) => s.제목 === 'AI 숏폼 자동 자막 도구');
  const 영 = 신호.find((s) => s.제목 === 'Voice memo to shorts');
  assert.deepEqual([한.url, 한.discovered_at, 한.출처], ['https://tool.example.com/launch?utm_source=x', '2026-11-01', 'SHIFT 원천 수집']);
  assert.deepEqual([영.url, 영.discovered_at, 영.first_published_at, 영.출처], ['https://voice.example.com/p', '2026-11-01', '2026-10-31', 'HN']);
  assert.ok(!JSON.stringify(신호).includes('한글 자막 오류'), '칭찬 · 불만 원문은 원장에 남지 않는다');
  const p = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측: new Map([[한.signal_id, { 독립2차글: 6, 마켓추세: '상승' }]]) });
  assert.deepEqual(p.처리.map((x) => [x.signal_id, x.회차]).sort(), [[한.signal_id, 'D10'], [영.signal_id, 'D10']].sort());
  assert.equal(p.처리.find((x) => x.signal_id === 한.signal_id).결과, '생존 후보');
});

test('[검수 P1-11] 반박 해소는 일반론(「검토 완료」)과 근거 없는 객체를 INVALID_GENERIC_RESOLUTION으로 거절하고, url · 실험ID · 실측수치 + 반증내용 10자 이상만 받는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박('성립'), 오늘: '2026-11-02' });
  const rb = 적.뷰짓기(폴더).기회.get(oid).반박[0].rebuttal_id;
  const 해소 = (근거) => () => 만.반박({ 상태폴더: 폴더, 기회: oid, 입력: { 해소: rb, 근거 }, 오늘: '2026-11-03' });
  for (const 나쁜 of ['검토 완료', '같은 과제 블라인드에서 반증 조건을 확인했다', { 반증내용: '같은 과제 블라인드에서 반증 조건을 확인했다' }, { url: 'https://x.example.com/r', 반증내용: '검토 완료' },
    { url: 'ftp://x.example.com/r', 반증내용: '같은 과제 블라인드에서 반증 조건 확인' }, { 실험ID: 'exp-1', 반증내용: '확인함' }]) {
    assert.throws(해소(나쁜), (e) => e.code === 'INVALID_GENERIC_RESOLUTION', JSON.stringify(나쁜));
  }
  assert.equal(적.뷰짓기(폴더).기회.get(oid).미해소성립, 1, '거절된 해소는 아무것도 바꾸지 않는다');
  const ok = 해소({ url: 'https://lab.example.com/blind/1?token=T#x', 반증내용: '블라인드 승률 30%로 캡컷이 반증 조건 아래였다' })();
  assert.equal(ok.근거.url, 'https://lab.example.com/blind/1');
  assert.equal(적.뷰짓기(폴더).기회.get(oid).미해소성립, 0);
  // CLI도 종료 2
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박('성립', '반박AI-2'), 오늘: '2026-11-03' });
  const rb2 = 적.뷰짓기(폴더).기회.get(oid).반박.find((x) => !x.해소).rebuttal_id;
  const p = spawnSync(process.execPath, [만기도구, '반박', '--기회', oid, '--입력', JSON.stringify({ 해소: rb2, 근거: '검토 완료' }), '--상태폴더', 폴더], { encoding: 'utf8' });
  assert.equal(p.status, 2, p.stderr);
  assert.match(p.stderr, /INVALID_GENERIC_RESOLUTION/);
});

test('[검수 P1-12] D10 생존은 통과한 프록시 종류 수 2 이상: 실무 정착 하나만(가중 2)은 기준 미달, 우선순위점수에는 가중이 남는다', () => {
  const s = { first_published_at: '2026-11-01', 관측창: { 지표종류: '스냅샷' } };
  const 하나 = 만.판정하기(s, 'D10', { 실무정착: 5 }, null);
  assert.deepEqual([하나.결과, 하나.통과종류수, 하나.우선순위점수], ['기준 미달', 1, 2]);
  const 둘 = 만.판정하기(s, 'D10', { 실무정착: 5, 마켓추세: '상승' }, null);
  assert.deepEqual([둘.결과, 둘.통과종류수, 둘.우선순위점수], ['생존 후보', 2, 3]);
  assert.equal(만.판정하기(s, 'D30', { 실무정착: 5 }, null).결과, '관측 불가');
});

test('[검수 P1-13] SQLite 정본: 파일 잠금 없이 shift_state.sqlite(WAL)에 쓰고, 두 프로세스가 함께 점검해도 판정은 (signal_id, 회차)당 한 번, 투영이 지워져도 다시 짓는다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1), 신제품줄(2)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.ok(fs.existsSync(path.join(폴더, 'shift_state.sqlite')));
  assert.equal(fs.existsSync(path.join(폴더, '.shift.lock')), false);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  db.close();
  const { spawn } = require('node:child_process');
  const 돌림 = () => new Promise((풀림) => {
    const c = spawn(process.execPath, [만기도구, '점검', '--오늘', '2026-11-11', '--실행', '--json', '--관측없음확정', '--상태폴더', 폴더], { env: { ...process.env, NODE_ENV: 'test' } });
    let out = '', err = '';
    c.stdout.on('data', (b) => { out += b; }); c.stderr.on('data', (b) => { err += b; });
    c.on('close', (status) => 풀림({ status, out, err }));
  });
  const 둘 = await Promise.all([돌림(), 돌림()]);
  for (const x of 둘) assert.equal(x.status, 0, x.err);
  assert.equal(둘.map((x) => JSON.parse(x.out).처리.length).reduce((a, b) => a + b, 0), 2, '두 실행이 나눠 한 번씩만 판정한다');
  assert.equal(읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'check').length, 2);
  // 투영(.jsonl · 뷰)이 사라지거나 뒤처져도 SQLite가 정본이라 판정이 겹치지 않고, 상태 명령이 투영을 다시 짓는다
  for (const f of ['signals.jsonl', 'signals_view.json']) fs.rmSync(path.join(폴더, f));
  const db2 = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  db2.prepare("UPDATE meta SET v = '0' WHERE k = 'projected_seq'").run();
  db2.close();
  assert.equal((await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true })).처리.length, 0);
  const s = spawnSync(process.execPath, [적재도구, '상태', '--json', '--상태폴더', 폴더], { encoding: 'utf8' });
  assert.equal(s.status, 0, s.stderr);
  assert.equal(읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'check').length, 2);
});

test('[검수 P1-13] 의무 재심: D30 서랍행과 연결 제품 기획의 재심이 한 트랜잭션에 적히고, 판정만 남고 끊긴 원장도 다음 점검이 재심을 채운다(한 번만)', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  const [sid] = 등록id(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-06' });
  const 관측 = new Map([[sid, { 부정: { 해지: true } }]]);
  const p = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-12-01', 실행: true, 관측 });
  assert.ok(p.처리.some((x) => x.회차 === 'D30' && x.결과 === '서랍행'));
  assert.deepEqual(p.재심, [oid]);
  assert.equal(적.뷰짓기(폴더).기회.get(oid).재심필요, true);
  // 끊긴 원장 흉내: 다른 폴더에서 판정 사건만 SQLite에 넣고(재심 없음) 다시 점검하면 재심을 채운다
  const 폴더2 = 임시(t);
  const r2 = await 급행준비(폴더2);
  const [oid2] = 기회ids(r2);
  const [sid2] = 등록id(r2);
  만.반박({ 상태폴더: 폴더2, 기회: oid2, 입력: 유효반박(), 오늘: '2026-11-03' });
  만.전이({ 상태폴더: 폴더2, 기회: oid2, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-06' });
  적.원장트랜잭션(폴더2, (tx) => {
    assert.equal(tx.판정선점(sid2, 'D30'), true);
    tx.덧붙이기('signals', [{ ev: 'check', signal_id: sid2, 회차: 'D30', key: `${sid2}#D30`, 결과: '서랍행', 날짜: '2026-12-01' }]);
  });
  assert.equal(적.뷰짓기(폴더2).기회.get(oid2).재심필요, false);
  const 다시 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더2, 오늘: '2026-12-02', 실행: true });
  assert.deepEqual(다시.재심, [oid2]);
  assert.equal((await 만.점검({ 관측없음확정: true, 상태폴더: 폴더2, 오늘: '2026-12-03', 실행: true })).재심.length, 0, '재심은 한 번만');
});

test('[검수 P1-13 · P3-4] CLI --오늘 · --날짜가 실제 오늘(KST)보다 뒤면 NODE_ENV=test나 --시뮬레이션허용 없이는 종료 2로 거절한다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const env = { ...process.env }; delete env.NODE_ENV;
  const 돌려 = (도구, ...a) => spawnSync(process.execPath, [도구, ...a, '--상태폴더', 폴더], { encoding: 'utf8', env });
  for (const a of [['점검', '--오늘', '2099-01-01', '--실행'], ['브리핑', '--오늘', '2099-01-01'], ['전이', '--기회', 'op_aaaaaa', '--상태', '기각', '--오늘', '2099-01-01']]) {
    const p = 돌려(만기도구, ...a);
    assert.equal(p.status, 2, `${a.join(' ')}: ${p.stderr}`);
    assert.match(p.stderr, /실제 오늘/);
  }
  assert.equal(읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'check').length, 0, '거절된 미래 점검은 아무것도 쓰지 않는다');
  const 입력 = path.join(폴더, '..', `shift-future-${process.pid}-${Date.now()}.jsonl`);
  t.after(() => fs.rmSync(입력, { force: true }));
  fs.writeFileSync(입력, JSON.stringify(신제품줄(9)) + '\n');
  assert.equal(돌려(적재도구, '적재', '--입력', 입력, '--날짜', '2099-01-01').status, 2);
  assert.equal(돌려(만기도구, '점검', '--오늘', '2099-01-01', '--시뮬레이션허용').status, 0, '명시 플래그는 받는다(보기만)');
  assert.equal(돌려(만기도구, '점검', '--오늘', '2026-11-11').status, 0, '지난 날짜는 받는다');
});

test('[검수 P1-14] RSI 목표는 절대 기준이라 회를 거듭해도 복리로 불지 않는다: 이전 2.0, 사후 0.857이면 목표 1.714로 내려가며 회당 -10%', async (t) => {
  const 폴더 = 임시(t);
  적.json쓰기(path.join(폴더, 'rsi_weights.json'), { 출처: { 큰출처: { 가중치: 2 } }, 반박AI: {}, 마지막실행: { D10판정수: 0 } });
  await RSI판(폴더, 10, 0);
  const 첫 = 적.json읽기(path.join(폴더, 'rsi_weights.json')).출처.큰출처.가중치;
  assert.ok(Math.abs(첫 - 1.8) < 1e-9, `옛 식(이전 × 사후/0.5)이면 2.2로 올랐다: ${첫}`);
  const 둘 = 만.rsi({ 상태폴더: 폴더, 실행: true }).출처.큰출처.가중치;
  assert.ok(Math.abs(둘 - 1.714285714285) < 1e-6, `목표에 닿으면 멈춘다: ${둘}`);
  const 셋 = 만.rsi({ 상태폴더: 폴더, 실행: true }).출처.큰출처.가중치;
  assert.ok(Math.abs(셋 - 둘) < 1e-9, '같은 표본이면 더 움직이지 않는다');
});

test('[검수 P1-10] 판 직행 차단: SHIFT 새로는 근거 없으면 설계중, 기획됨은 --기회ID(제품 기획) · --직접사유만 받고 0일 기회는 BLOCK_D0_DIRECT(종료 2), 판 다리 명령에 --기회ID가 붙는다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 판폴더 = path.join(뿌리폴더, '판'), 상태폴더 = path.join(뿌리폴더, '수집함', 'shift_state');
  fs.mkdirSync(판폴더, { recursive: true });
  // 0일 기회(관찰)와 실험을 통과한 제품 기획 기회
  await 적.적재([증거줄('가게A')], { 상태폴더, 날짜: '2026-11-01' });
  const r0 = await 적.적재([신제품줄(9, { 병목, 우리해법: '모티프 기억' })], { 상태폴더, 날짜: '2026-11-01' });
  const [관찰id] = 기회ids(r0);
  const r = await 적.적재([증거줄('가게B'), 돌파줄(1)], { 상태폴더, 날짜: '2026-11-01' });
  const [기획id] = 기회ids(r);
  만.반박({ 상태폴더, 기회: 기획id, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 다리 = 만.전이({ 상태폴더, 기회: 기획id, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-06' }).판다리;
  assert.deepEqual(다리.명령.slice(-2), ['--기회ID', 기획id]);
  const 판도구 = path.join(뿌리, 'tools', '오리진판.js');
  const env = { ...process.env, SYNK_ORIGIN_BOARD_DIR: 판폴더, SYNK_ORIGIN_LEASE_DB: path.join(뿌리폴더, 'lease.sqlite'), SYNK_ORIGIN_BOARD_GIT: path.join(뿌리폴더, '없는-저장소'), NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8' };
  const 판 = (...a) => spawnSync(process.execPath, [판도구, ...a], { encoding: 'utf8', env });
  const 머리상태 = (id) => /- 상태: (\S+)/.exec(fs.readFileSync(path.join(판폴더, fs.readdirSync(판폴더).find((f) => f.includes(id))), 'utf8'))[1];
  // 근거 없이: 기본 설계중, --상태 기획됨은 종료 2
  assert.equal(판('새로', 'shift', 'no-basis', '--제목', '0일 신호 직행').status, 0);
  assert.equal(머리상태('SHIFT-no-basis'), '설계중');
  const 막힘 = 판('새로', 'shift', 'no-basis-2', '--제목', '0일 신호 직행', '--상태', '기획됨');
  assert.equal(막힘.status, 2, 막힘.stderr);
  assert.match(막힘.stderr, /BLOCK_D0_DIRECT/);
  // 0일(관찰) 기회 · 없는 기회는 종료 2
  for (const id of [관찰id, 'op_ffffffffffff']) {
    const x = 판('새로', 'shift', `d0-${id.slice(3, 9)}`, '--제목', '0일', '--기회ID', id);
    assert.equal(x.status, 2, x.stderr);
    assert.match(x.stderr, /BLOCK_D0_DIRECT/);
  }
  // 제품 기획 기회는 유호님 승인을 남긴 뒤 기획됨으로 바로 만든다(기록에 기회가 남는다)
  만.유호님결정({ 상태폴더, 기회: 기획id, 결정: '승인', 오늘: '2026-11-06' });
  const 됨 = 판('새로', 'shift', 'from-bridge', '--제목', '판 다리', '--기회ID', 기획id);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(머리상태('SHIFT-from-bridge'), '기획됨');
  assert.match(fs.readFileSync(path.join(판폴더, fs.readdirSync(판폴더).find((f) => f.includes('from-bridge'))), 'utf8'), new RegExp(`기회 「${기획id}」`));
  // 설계중 → 기획됨: 근거 없으면 종료 2, 0일 기회도 2, --직접사유나 제품 기획 기회면 지나간다(점검 결함은 관문 3이 따로 본다)
  const 설계중id = fs.readdirSync(판폴더).find((f) => f.includes('SHIFT-no-basis.md')).replace(/\.md$/, '');
  const 올림 = (...a) => 판('상태', 설계중id, '기획됨', '--누가', '기획', ...a);
  assert.equal(올림().status, 2);
  assert.equal(올림('--기회ID', 관찰id).status, 2);
  const 직접 = 올림('--직접사유', '내부 운영 도구 정비');
  assert.notEqual(직접.status, 2, 직접.stderr);
  assert.ok(!/BLOCK_D0_DIRECT/.test(직접.stderr), 직접.stderr);
  // 엔터 장에는 --기회ID를 주지 못한다
  assert.equal(판('새로', 'marketing', 'not-shift', '--제목', 'x', '--기회ID', 기획id).status, 2);
});

/* ── GPT r2 최종 보완(2026-12-07): 중첩 화이트리스트 · 정규URL 폴백 금지 · 해소 정제 후 검사 · 실험 수치 · RSI 한 트랜잭션 · 상태 폴더 폴백 ── */

test('[r2 P1-1] 전이 근거는 설계된 칸만: 바깥손님근거의 첨부설명 · 원문 · 이메일 · 조직 원문과 임의 근거 칸 · 실험 임의 칸은 원장 · 뷰에 남지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  근.바깥손님근거 = [{ 조직: '비밀빵집상호', 날짜: '2026-11-02', url: 'https://bakery.example.com/review?SAMLResponse=SAMLX&page=2#a', 출처유형: '후기', 확인상태: '확인',
    첨부설명: '첨부-leak-설명', 원문: '원문-leak-본문', 이메일: 'owner@bakery.example.com', 전화: '010-1234-5678' }];
  근.임의메모 = '임의칸-leak'; 근.실험 = { ...근.실험, 실험메모: '실험칸-leak', 실험ID: 'exp-7' };
  근.사유요약 = `${'아주 긴 사유 '.repeat(40)}「인용-leak」`;
  근.reopen_trigger = { metric: '비용', operator: '<=', threshold: 3, unit: '원', 덧칸: 'rt-leak' };
  만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: 근, 오늘: '2026-11-06' });
  const ev = 읽기(폴더, 'opportunities.jsonl').find((e) => e.ev === 'transition' && e.으로 === '제품 기획');
  const 허용 = ['수요등급', '기술등급', '실험', '실험결과', '기각잣대통과', '본질잣대', '엔터첫손님', '엔터첫손님부서', '바깥손님근거', 'reopen_trigger', '사유', '사유요약', '판정일', '반박해소수', '경쟁실패빈틈', '유료결제', '수요', '기술돌파', '반박병행', 'TTL일'];
  assert.ok(Object.keys(ev.근거).every((k) => 허용.includes(k)), JSON.stringify(Object.keys(ev.근거)));
  assert.deepEqual(Object.keys(ev.근거.바깥손님근거[0]).sort(), ['url', '날짜', '조직해시', '출처유형', '확인상태'].sort());
  assert.equal(ev.근거.바깥손님근거[0].url, 'https://bakery.example.com/review?page=2');
  assert.match(ev.근거.바깥손님근거[0].조직해시, /^org_[0-9a-f]{16}$/);
  assert.deepEqual(Object.keys(ev.근거.실험).sort(), ['시작과업수', '승', '무', '사람수정분_실험', '사람수정분_대안', '실험ID'].sort());
  assert.deepEqual(Object.keys(ev.근거.reopen_trigger).sort(), ['metric', 'operator', 'threshold', 'unit']);
  assert.ok(ev.근거.사유요약.length <= 160);
  const 글 = 모든글(폴더) + fs.readFileSync(path.join(폴더, '판다리', `${oid}.json`), 'utf8');
  for (const 금지 of ['비밀빵집상호', '첨부-leak', '원문-leak', 'owner@bakery', '010-1234', '임의칸-leak', '실험칸-leak', '인용-leak', 'rt-leak', 'SAMLX']) assert.ok(!글.includes(금지), `${금지}가 남았다`);
  assert.deepEqual(적.뷰짓기(폴더).기회.get(oid).기획근거.실험.시작과업수, 10, '판 다리 · 뷰가 쓰는 실험 칸은 남는다');
});

test('[r2 P1-1] 구 JSONL 이관: 신호 · 병목 · 기회 사건마다 허용 칸만 SQLite · JSONL · 뷰로 들인다(임의 맨 위 칸 · 중첩 임의 칸 제거)', async (t) => {
  const 폴더 = 임시(t);
  const 줄 = (이름, xs) => fs.writeFileSync(path.join(폴더, 이름), xs.map((x) => JSON.stringify(x)).join('\n') + '\n');
  줄('signals.jsonl', [{ ev: 'registered', signal_id: 'sg_old1', 날짜: '2026-11-01', at: 'x', 임의칸: 'top-leak', 신호: { 제목: '옛 신호', url: 'https://old.example.com/a?token=TK1&id=3', 출처: '레딧', 첨부설명: 'sig-nested-leak', discovered_at: '2026-11-01', first_published_at: '2026-11-01', 관측창: { d10_due: '2026-11-11', d30_due: '2026-12-01' } } }]);
  줄('bottlenecks.jsonl', [{ ev: 'opened', bottleneck_id: 'bn_old', 누가: '1인 사장님', 막힌곳: '손', 과업: '숏폼 제작', 날짜: '2026-11-01', 사람메모: 'bn-leak' },
    { ev: 'evidence', bottleneck_id: 'bn_old', event_key: 'ev1', 날짜: '2026-11-01', 증거: { 조직: '가게', 확인: true, 연락처메모: 'evi-leak', url: 'https://cafe.example.com/1' } }]);
  줄('opportunities.jsonl', [{ ev: 'created', opportunity_id: 'op_old', bottleneck_id: 'bn_old', signal_id: 'sg_old1', 우리해법: '해법', 날짜: '2026-11-01', 비고: 'op-leak' },
    { ev: 'transition', opportunity_id: 'op_old', 부터: '관찰', 으로: '기각', 사유: '비교 실험 실패', reopen_trigger: { metric: 'm', operator: '<', threshold: 1, unit: 'u', x: 'rt-leak' }, 날짜: '2026-11-02',
      근거: { 사유: '비교 실험 실패', 바깥손님근거: [{ 조직: '옛조직상호', 첨부설명: 'out-leak', url: 'https://x.example.com/r' }], 비밀근거: 'gr-leak' } },
    { ev: '모르는사건', opportunity_id: 'op_old', 날짜: '2026-11-03', 아무칸: 'unknown-leak' }]);
  // 첫 쓰기 트랜잭션이 옛 JSONL을 들인다
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-04' });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  const 본문 = db.prepare('SELECT body FROM events').all().map((x) => x.body).join('\n');
  db.close();
  const 글 = 본문 + 모든글(폴더);
  for (const 금지 of ['top-leak', 'sig-nested-leak', 'TK1', 'bn-leak', 'evi-leak', 'op-leak', 'rt-leak', 'out-leak', '옛조직상호', 'gr-leak', 'unknown-leak']) assert.ok(!글.includes(금지), `${금지}가 이관 뒤에도 남았다`);
  const v = 적.뷰짓기(폴더);
  assert.equal(v.신호.get('sg_old1').url, 'https://old.example.com/a?id=3', '허용 칸은 그대로 들어온다');
  assert.equal(v.기회.get('op_old').상태, '기각');
  assert.equal(v.기회.get('op_old').reopen_trigger.metric, 'm');
  assert.equal(v.병목.get('bn_old').증거.length, 1);
});

test('[r2 P1-2] 정규URL: 안전URL이 거절한 주소(계정 정보 · http(s) 아님)는 원래 주소로 폴백하지 않고 null, 묶음키는 제목으로 짓는다', () => {
  assert.equal(적.정규URL('https://user:pw-secret@x.example.com/a'), null);
  assert.equal(적.정규URL('ftp://x.example.com/a?token=T'), null);
  assert.equal(적.정규URL('not a url pw-secret'), null);
  const 키 = 적.묶음키({ url: 'https://user:pw-secret@x.example.com/a', 제작사: 'm', first_published_at: '2026-11-01', 제목: '제목 하나' });
  assert.ok(!키.includes('pw-secret') && 키.startsWith('제목:제목 하나'), 키);
  assert.equal(적.정규URL('https://www.Example.com/a/?utm_source=x&id=2#top'), 'example.com/a?id=2');
});

test('[r2 P1-8] 반박 해소: 따옴표로 감싸 정제 뒤 빈칸이 되는 일반론(「"검토 완료 확인 처리"」)은 INVALID_GENERIC_RESOLUTION', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박('성립'), 오늘: '2026-11-02' });
  const rb = 적.뷰짓기(폴더).기회.get(oid).반박[0].rebuttal_id;
  for (const 반증내용 of ['"검토 완료 확인 처리"', '「검토 완료 확인 처리했다는 사실」', '“검토 완료” 확인', '검토 완료 sk-abcdefghijklmnopqrstuvwxyz1234']) {
    assert.throws(() => 만.반박({ 상태폴더: 폴더, 기회: oid, 입력: { 해소: rb, 근거: { url: 'https://lab.example.com/r', 반증내용 } }, 오늘: '2026-11-03' }),
      (e) => e.code === 'INVALID_GENERIC_RESOLUTION', 반증내용);
  }
  assert.equal(적.뷰짓기(폴더).기회.get(oid).미해소성립, 1);
  const ok = 만.반박({ 상태폴더: 폴더, 기회: oid, 입력: { 해소: rb, 근거: { url: 'https://lab.example.com/r', 반증내용: '블라인드 승률 30%로 "캡컷" 반증 조건 아래였다' } }, 오늘: '2026-11-03' });
  assert.ok(!ok.근거.반증내용.includes('"'));
});

test('[r2 P1-9] 실험 수치: 음수 · 소수 · 승+무 초과 · 시작 0 · 대안 수정 시간 0 · NaN은 계산 전에 INVALID_EXPERIMENT(종료 2), 실험결과 · 실험수정시간 이름도 받는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  const 시도 = (실험) => () => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, 실험: { ...근.실험, ...실험 } }, 오늘: '2026-11-06' });
  for (const 나쁜 of [{ 승: -4 }, { 승: 6.5 }, { 무: -1 }, { 승: 8, 무: 5 }, { 시작과업수: 0 }, { 시작과업수: -10 }, { 패: 9 }, { 사람수정분_대안: 0 }, { 사람수정분_실험: -30 },
    { 사람수정분_실험: Number.NaN }, { 사람수정분_대안: Infinity }, { 승: '6' }]) {
    assert.throws(시도(나쁜), (e) => e.code === 'INVALID_EXPERIMENT' && e.종료 === 2, JSON.stringify(나쁜));
  }
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험', '거절은 아무것도 쓰지 않는다');
  const p = spawnSync(process.execPath, [만기도구, '전이', '--기회', oid, '--상태', '제품 기획', '--근거', JSON.stringify({ ...근, 실험: { ...근.실험, 승: -6 } }), '--오늘', '2026-11-06', '--상태폴더', 폴더],
    { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } });
  assert.equal(p.status, 2, p.stderr);
  assert.match(p.stderr, /INVALID_EXPERIMENT/);
  const { 실험, ...나머지 } = 근;
  const ok = 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...나머지, 실험결과: { 시작과업수: 10, 승: 6, 무: 0, 패: 4, 실험수정시간: 30, 대안수정시간: 90, 기준대안: '캡컷' } }, 오늘: '2026-11-06' });
  assert.equal(ok.으로, '제품 기획');
  assert.match(ok.판다리.장초안.근거[2], /60\.0%/);
});

test('[r2 P2-3] 자동 RSI: 판정 · 3건 도달 확인 · 가중치 갱신 · 표본 커서가 한 트랜잭션이라 가중치 파일이 지워져도 · 네 점검이 함께 돌아도 같은 D10 표본에 한 번만 건다', async (t) => {
  const 폴더 = 임시(t);
  await RSI판(폴더, 4, 0);
  assert.equal(읽기(폴더, 'rsi.jsonl').length, 1);
  fs.rmSync(path.join(폴더, 'rsi_weights.json'));
  const 다시 = await 만.점검({ 관측없음확정: true, 상태폴더: 폴더, 오늘: '2026-11-12', 실행: true });
  assert.equal(다시.rsi, null, 'SQLite 원장의 rsi_run 커서를 본다');
  assert.equal(읽기(폴더, 'rsi.jsonl').length, 1);
  // 동시 실행: 새 D10 표본 3건을 네 프로세스가 함께 점검한다
  const 폴더2 = 임시(t);
  await 적.적재([신제품줄(1), 신제품줄(2), 신제품줄(3)], { 상태폴더: 폴더2, 날짜: '2026-11-01' });
  const { spawn } = require('node:child_process');
  const 돌림 = () => new Promise((풀림) => {
    const c = spawn(process.execPath, [만기도구, '점검', '--오늘', '2026-11-11', '--실행', '--json', '--관측없음확정', '--상태폴더', 폴더2], { env: { ...process.env, NODE_ENV: 'test' } });
    let out = '', err = '';
    c.stdout.on('data', (b) => { out += b; }); c.stderr.on('data', (b) => { err += b; });
    c.on('close', (status) => 풀림({ status, out, err }));
  });
  const 넷 = await Promise.all([돌림(), 돌림(), 돌림(), 돌림()]);
  for (const x of 넷) assert.equal(x.status, 0, x.err);
  assert.equal(넷.filter((x) => JSON.parse(x.out).rsi?.적용).length, 1, '한 실행만 RSI를 적용한다');
  assert.equal(읽기(폴더2, 'rsi.jsonl').length, 1);
  assert.equal(읽기(폴더2, 'rsi.jsonl')[0].D10판정수, 3);
});

test('[r2 P1-3 · P2-2] 원장 자리: --상태폴더가 없으면 SYNK_SHIFT_STATE_DIR → 이 작업본(원장 있을 때) → 공용 작업본(원장 있을 때) 차례, .gitignore가 *.sqlite-journal · 적재기록도 막는다', (t) => {
  const 공용 = 임시(t);
  const 공용상태 = path.join(공용, 'docs', '오리진', '수집함', 'shift_state');
  assert.equal(만.기본SHIFT상태폴더({ SYNK_SHIFT_STATE_DIR: 공용상태 }), 공용상태);
  // 이 작업본 자리는 빈 임시 작업본으로 준다(실제 docs/오리진/수집함/shift_state의 원장 유무에 따라 갈리지 않게).
  const 빈작업본 = 임시(t);
  const 빈작업본상태 = path.join(빈작업본, 'docs', '오리진', '수집함', 'shift_state');
  const 환경 = { SYNK_ORIGIN_WORKTREE_ROOT: 빈작업본, SYNK_ORIGIN_SHARED_ROOT: 공용 };
  // r3 P1-B: 어디에도 원장이 없으면 공용 작업본 자리(새 워크트리가 빈 원장을 따로 만들지 않게). 명시 작업본 인자는 그대로 존중한다.
  assert.equal(만.기본SHIFT상태폴더(환경), 공용상태, '공용에도 원장이 없으면 공용 작업본 자리');
  assert.equal(만.기본SHIFT상태폴더(환경, { 작업본: 뿌리 }), 적.작업본상태폴더, '명시 작업본은 그대로 존중');
  fs.mkdirSync(공용상태, { recursive: true });
  fs.writeFileSync(path.join(공용상태, 'opportunities.jsonl'), '');
  assert.equal(만.기본SHIFT상태폴더(환경), 공용상태, '새 워크트리는 공용 작업본 원장을 본다');
  fs.mkdirSync(빈작업본상태, { recursive: true });
  fs.writeFileSync(path.join(빈작업본상태, 'shift_state.sqlite'), '');
  assert.equal(만.기본SHIFT상태폴더(환경), 빈작업본상태, '이 작업본에 원장이 있으면 공용보다 먼저 본다');
  const 무시 = 무시검사(t);
  for (const f of ['shift_state.sqlite-journal', '적재기록.json']) assert.ok(무시(`docs/오리진/수집함/shift_state/${f}`), f);
  assert.ok(!무시('docs/오리진/수집함/shift_state/이관표_20261207.json'));
});

/* ── GPT 6.2 r3 잔존 · 신규 P1 · P2(2026-12-07) ── */

test('[r3 P1-1 · P1-2] 구 JSONL 이관 · 새 적재: 재현근거와 그 안의 비용 등 중첩 객체는 허용 칸만, 구 원장의 url · url_norm에 남은 SAMLResponse는 다시 뗀다', async (t) => {
  const 폴더 = 임시(t);
  const 줄 = (이름, xs) => fs.writeFileSync(path.join(폴더, 이름), xs.map((x) => JSON.stringify(x)).join('\n') + '\n');
  줄('signals.jsonl', [{ ev: 'registered', signal_id: 'sg_old2', 날짜: '2026-11-01', at: 'x', 신호: {
    제목: '옛 돌파 신호', url: 'https://old.example.com/a?SAMLResponse=SAMLQ1&id=3', url_norm: 'old.example.com/a?SAMLResponse=SAMLQ1&id=3', 출처: '레딧',
    discovered_at: '2026-11-01', first_published_at: '2026-11-01', 관측창: { d10_due: '2026-11-11', d30_due: '2026-12-01', 덧칸: 'win-leak' },
    재현근거: { 하네스: '골든 과제', 비용: { 금액: 1200, 통화: 'KRW', 단위: '건', 요약: '편집 단가', 첨부설명: 'cost-nested-leak' }, 소요분: 40, 수정률: 0.2, 실패율: 0.1,
      url: 'https://bench.example.com/r?token=RTK1&id=9', 날짜: '2026-11-01', 요약: '고정 하네스 결과', 첨부설명: 'repro-leak', 시간: { 전: 180, 후: 40, 메모: 'time-leak' } },
    흡수위험: { 등급: '낮음', 근거유형: '공개 로드맵', 출처: 'https://road.example.com/?SAMLResponse=SAMLQ2', 비밀: 'abs-leak' },
  } }]);
  await 적.적재([돌파줄(1, { 재현근거: { 하네스: '숏폼 골든 과제', 시간: { 전: 180, 후: 40 }, 비용: { 전: 10, 후: 2, 첨부설명: 'fresh-cost-leak' }, 첨부설명: 'fresh-leak' } })], { 상태폴더: 폴더, 날짜: '2026-11-04' });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  const 본문 = db.prepare('SELECT body FROM events').all().map((x) => x.body).join('\n');
  db.close();
  const 글 = 본문 + 모든글(폴더);
  for (const 금지 of ['cost-nested-leak', 'repro-leak', 'time-leak', 'RTK1', 'SAMLQ1', 'SAMLQ2', 'abs-leak', 'win-leak', 'fresh-cost-leak', 'fresh-leak', 'SAMLResponse']) assert.ok(!글.includes(금지), `${금지}가 남았다`);
  const v = 적.뷰짓기(폴더);
  const 옛 = v.신호.get('sg_old2');
  assert.equal(옛.url, 'https://old.example.com/a?id=3');
  assert.equal(옛.url_norm, 'old.example.com/a?id=3');
  assert.deepEqual(옛.재현근거.비용, { 금액: 1200, 통화: 'KRW', 단위: '건', 요약: '편집 단가' });
  assert.deepEqual(Object.keys(옛.재현근거).sort(), ['비용', '소요분', '수정률', '시간', '실패율', '요약', 'url', '날짜', '하네스'].sort());
  assert.equal(옛.재현근거.url, 'https://bench.example.com/r?id=9');
  assert.deepEqual(옛.재현근거.시간, { 전: 180, 후: 40 });
  const 새 = [...v.신호.values()].find((s) => s.signal_id !== 'sg_old2');
  assert.equal(새.기술돌파, '재현 통과', '허용 칸(하네스 · 시간 전후)은 그대로라 재현 판정은 바뀌지 않는다');
  assert.deepEqual(새.재현근거.비용, { 전: 10, 후: 2 });
  // 여러 번 정제해도 같다.
  const 한번 = 적.재현근거정제(옛.재현근거);
  assert.deepEqual(적.재현근거정제(한번), 한번);
});

test('[r3 P1-9] 반박 해소: 반증내용 · 실험ID · url이 글이 아니면({} · [] · 참거짓) 거절하고, 상투어 조합(「검토 완료 및 확인 완료」)도 INVALID_GENERIC_RESOLUTION', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박('성립'), 오늘: '2026-11-02' });
  const rb = 적.뷰짓기(폴더).기회.get(oid).반박[0].rebuttal_id;
  const 해소 = (근거) => () => 만.반박({ 상태폴더: 폴더, 기회: oid, 입력: { 해소: rb, 근거 }, 오늘: '2026-11-03' });
  const 무효 = (e) => e.code === 'INVALID_GENERIC_RESOLUTION' && e.종료 === 2;
  const 좋은글 = '블라인드 승률이 30%로 캡컷 대비 반증 조건 아래였다';
  for (const 근거 of [
    { 실험ID: {}, 반증내용: {} },
    { 실험ID: 'exp-1', 반증내용: {} },
    { 실험ID: {}, 반증내용: 좋은글 },
    { url: ['https://lab.example.com/r'], 반증내용: 좋은글 },
    { 실험ID: true, 반증내용: 좋은글 },
    { 실험ID: 'exp-1', 반증내용: ['블라인드 승률 30%'] },
    { 실험ID: 'exp-1', 반증내용: '검토 완료 및 확인 완료' },
    { 실험ID: 'exp-1', 반증내용: '검토 후 이상 없음 확인 완료 처리함' },
    { url: 'https://lab.example.com/r', 반증내용: '문제 없음, 정상 통과 승인 예정 진행' },
  ]) assert.throws(해소(근거), 무효, JSON.stringify(근거));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).미해소성립, 1, '거절은 해소로 세지 않는다');
  assert.ok(!모든글(폴더).includes('[object Object]'));
  assert.ok(만.실질내용('검토 완료 및 확인 완료').length < 6);
  const ok = 해소({ 실험ID: 'exp-1', 반증내용: 좋은글 })();
  assert.equal(ok.근거.실험ID, 'exp-1');
  assert.equal(적.뷰짓기(폴더).기회.get(oid).미해소성립, 0);
});

test('[r3 P1-8] 실험 수치: 실험 · 실험결과 · 사람수정분_* · *수정시간 별칭을 모두 검사(오염 · 모순이면 INVALID_EXPERIMENT)하고 원장에는 정규 구조 하나만 남긴다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  const 시도 = (덧) => () => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, ...덧 }, 오늘: '2026-11-06' });
  const 무효 = (e) => e.code === 'INVALID_EXPERIMENT' && e.종료 === 2;
  for (const 덧 of [
    { 실험: { ...근.실험, 실험수정시간: -1 } },
    { 실험: { ...근.실험, 대안수정시간: 0 } },
    { 실험결과: { 시작과업수: 0, 승: 0 } },
    { 실험결과: { 시작과업수: 10, 승: -3 } },
    { 실험결과: { 시작과업수: 10, 승: 8, 무: 5 } },
    { 실험결과: { 시작과업수: 10, 승: 6.5 } },
    { 실험: { ...근.실험, 실험수정시간: 40 } },
    { 실험결과: { ...근.실험, 승: 7 } },
    { 실험결과: [] },
  ]) assert.throws(시도(덧), 무효, JSON.stringify(덧));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험', '거절은 아무것도 쓰지 않는다');
  // 같은 값의 별칭은 받되 원장에는 정규 이름 하나만 남는다.
  const ok = 시도({ 실험: { ...근.실험, 실험수정시간: 30, 대안수정시간: 90, 실험ID: 'exp-9', 덧칸: 'x-leak' }, 실험결과: { 시작과업수: 10, 승: 6, 무: 0 } })();
  assert.equal(ok.으로, '제품 기획');
  const ev = 읽기(폴더, 'opportunities.jsonl').find((e) => e.ev === 'transition' && e.으로 === '제품 기획');
  assert.equal(ev.근거.실험결과, undefined, '미검증 별칭 묶음(실험결과)이 남았다');
  assert.deepEqual(Object.keys(ev.근거.실험).sort(), ['시작과업수', '승', '무', '사람수정분_실험', '사람수정분_대안', '실험ID'].sort());
  assert.ok(!JSON.stringify(ev).includes('수정시간') && !JSON.stringify(ev).includes('x-leak'));
});

test('[r3 신규 P1-C] 바깥손님근거: 안전URL이 거절하는 주소 1건뿐이면 판정 전에 정제해 0건으로 보고 거절하고, 섞여 있으면 유효 항목만 남긴다([{}] 승격 차단)', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  const 나쁜 = { url: 'https://owner:pw-secret@bakery.example.com/review' };
  assert.deepEqual(만.유효바깥손님근거([나쁜]), []);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, 바깥손님근거: [나쁜] }, 오늘: '2026-11-06' }),
    (e) => e.code === 'GATE_REFUSED' && /바깥 손님/.test(e.message));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  const ok = 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, 바깥손님근거: [나쁜, { 조직: '빵집', 날짜: '2026-11-02', 출처유형: '후기' }] }, 오늘: '2026-11-06' });
  assert.equal(ok.으로, '제품 기획');
  const ev = 읽기(폴더, 'opportunities.jsonl').find((e) => e.ev === 'transition' && e.으로 === '제품 기획');
  assert.equal(ev.근거.바깥손님근거.length, 1);
  assert.ok(ev.근거.바깥손님근거.every((e) => Object.keys(e).length && (e.url || (e.출처유형 && e.조직해시 && e.날짜))), JSON.stringify(ev.근거.바깥손님근거));
  assert.ok(!모든글(폴더).includes('pw-secret'));
});

test('[r3 신규 P1-A] 관측 자료 없는 일일 점검은 D10을 「관측 불가」로 소진하지 않고 관측대기로만 돌려주며, 뒤에 들어온 진짜 관측으로 판정한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  const 빈 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true });
  assert.equal(빈.처리.length, 0, '관측 없이 D10을 확정했다');
  assert.deepEqual(빈.관측대기.map((x) => [x.signal_id, x.회차]), [[sid, 'D10']]);
  const { DatabaseSync } = require('node:sqlite');
  const 체크수 = () => { const d = new DatabaseSync(path.join(폴더, 'shift_state.sqlite')); try { return d.prepare('SELECT COUNT(*) AS n FROM checks').get().n; } finally { d.close(); } };
  assert.equal(체크수(), 0, 'UNIQUE(signal_id, D10)을 소진했다');
  // 다른 신호의 관측만 담은 관측 묶음이 와도, 그 신호의 관측이 없으면 확정하지 않는다.
  assert.equal((await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측: new Map([['sg_다른', { 독립2차글: 9 }]]) })).처리.length, 0);
  // 진짜 관측(독립 2차 글 5건 + 실무 정착 1건)이 오면 처리된다.
  const 진짜 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-12', 실행: true, 관측: new Map([[sid, { 독립2차글: 5, 실무정착: 1 }]]) });
  assert.deepEqual(진짜.처리.map((p) => [p.signal_id, p.회차, p.결과]), [[sid, 'D10', '생존 후보']]);
  assert.equal(체크수(), 1);
  // 명시 관측없음확정이면 관측 없이도 확정한다(D30).
  const 확정 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-12-01', 실행: true, 관측없음확정: true });
  assert.deepEqual(확정.처리.map((p) => [p.회차, p.결과]), [['D30', '관측 불가']]);
});

test('[r3 신규 P1-B] 상태 폴더: SHIFT적재분류.js · SHIFT만기추적.js · 오리진판.js · 오리진매일동기화.js가 한 기본상태폴더를 쓰고, 적재 CLI도 SYNK_SHIFT_STATE_DIR를 따른다', (t) => {
  const 공용 = 임시(t);
  const 입력 = path.join(공용, '입력.jsonl');
  fs.writeFileSync(입력, `${JSON.stringify(신제품줄(1))}\n`);
  const env = { ...process.env, SYNK_SHIFT_STATE_DIR: path.join(공용, 'shared_state'), NODE_ENV: 'test' };
  const 적재 = spawnSync(process.execPath, [적재도구, '적재', '--입력', 입력, '--날짜', '2026-11-01', '--json'], { encoding: 'utf8', env });
  assert.equal(적재.status, 0, 적재.stderr);
  assert.ok(fs.existsSync(path.join(공용, 'shared_state', 'shift_state.sqlite')), '적재 CLI가 SYNK_SHIFT_STATE_DIR를 무시했다');
  const 상태 = spawnSync(process.execPath, [적재도구, '상태', '--json'], { encoding: 'utf8', env });
  assert.equal(JSON.parse(상태.stdout).신호.전체, 1);
  const 점검 = spawnSync(process.execPath, [만기도구, '점검', '--오늘', '2026-11-11', '--json'], { encoding: 'utf8', env });
  assert.equal(점검.status, 0, 점검.stderr);
  assert.equal(JSON.parse(점검.stdout).관측대기.length, 1, '만기 CLI가 같은 원장을 본다');
  const e = { SYNK_SHIFT_STATE_DIR: path.join(공용, 'shared_state') };
  assert.equal(만.기본SHIFT상태폴더(e), 적.기본상태폴더(e));
  assert.equal(적.기본상태폴더(e, { 상태폴더: path.join(공용, 'x') }), path.join(공용, 'x'), '--상태폴더가 가장 앞선다');
  for (const f of ['오리진판.js', '오리진매일동기화.js', 'SHIFT만기추적.js']) {
    assert.match(fs.readFileSync(path.join(뿌리, 'tools', f), 'utf8'), /기본상태폴더\(process\.env|적재\.기본상태폴더\(env/, `${f}가 단일 정본 기본상태폴더를 쓰지 않는다`);
  }
});

test('[r3 P2-3] RSI 가중치 · 커서는 rsi_state(SQLite)에 같은 트랜잭션으로 적고, 커밋이 실패하면 rsi_weights.json도 앞서 나가지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await RSI판(폴더, 2, 0); // D10 2건: 자동 RSI 박자(3건) 전
  assert.equal(fs.existsSync(path.join(폴더, 'rsi_weights.json')), false);
  assert.throws(() => 적.원장트랜잭션(폴더, (tx) => {
    만.rsi적용(폴더, 만.rsi계산(폴더, tx.원장(), { tx }), tx);
    throw new Error('커밋 전 실패');
  }), /커밋 전 실패/);
  assert.equal(fs.existsSync(path.join(폴더, 'rsi_weights.json')), false, '커밋이 실패했는데 JSON 커서가 진행됐다');
  assert.equal(적.상태값읽기(폴더, 적.RSI상태키), null);
  assert.equal(읽기(폴더, 'rsi.jsonl').length, 0);
  const r = 만.rsi({ 상태폴더: 폴더, 실행: true });
  assert.equal(r.적용, true);
  const 정본 = 적.상태값읽기(폴더, 적.RSI상태키);
  assert.equal(정본.마지막실행.D10판정수, 2);
  assert.deepEqual(적.json읽기(path.join(폴더, 'rsi_weights.json')), 정본, 'JSON은 커밋된 rsi_state의 투영이다');
  // JSON 투영이 지워져도 정본(rsi_state)의 커서를 본다.
  fs.rmSync(path.join(폴더, 'rsi_weights.json'));
  assert.equal(만.가중치읽기(폴더).마지막실행.D10판정수, 2);
  const 소스 = fs.readFileSync(만기도구, 'utf8');
  assert.ok(!/json쓰기\(path\.join\(폴더, 뷰파일\.rsi\), 저장\);\n\s*return/.test(소스), '트랜잭션 안에서 rsi_weights.json을 바로 쓴다');
});

test('[r3 P2-5] 적재 파일 기록: 같은 파일 · 같은 sha256으로 두 프로세스가 함께 적재해도 ingested_files가 한 번만 받아 전재가 늘지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const 입력 = path.join(폴더, '..', `${path.basename(폴더)}-in.json`);
  fs.writeFileSync(입력, JSON.stringify([신제품줄(2), 신제품줄(3)]));
  t.after(() => fs.rmSync(입력, { force: true }));
  const 글 = `const 적 = require(${JSON.stringify(적재도구)}); const 줄 = JSON.parse(require('node:fs').readFileSync(${JSON.stringify(입력)}, 'utf8'));
    적.적재(줄, { 상태폴더: ${JSON.stringify(폴더)}, 날짜: '2026-11-02', 파일기록: { file_key: '2026-11-02/SHIFT_줄.jsonl', sha256: 'a'.repeat(64) } }).then((r) => console.log(JSON.stringify({ 건너뜀: !!r.건너뜀 })));`;
  const { spawn } = require('node:child_process');
  const 돌림 = () => new Promise((풀림) => {
    const c = spawn(process.execPath, ['-e', 글], { env: { ...process.env, NODE_ENV: 'test' } });
    let out = '', err = '';
    c.stdout.on('data', (b) => { out += b; }); c.stderr.on('data', (b) => { err += b; });
    c.on('close', (status) => 풀림({ status, out, err }));
  });
  const 둘 = await Promise.all([돌림(), 돌림(), 돌림()]);
  for (const x of 둘) assert.equal(x.status, 0, x.err);
  assert.equal(둘.filter((x) => !JSON.parse(x.out).건너뜀).length, 1, '한 실행만 적재해야 한다');
  const 사건 = 읽기(폴더, 'signals.jsonl');
  assert.equal(사건.filter((e) => e.ev === 'registered').length, 3);
  assert.equal(사건.filter((e) => e.ev === 'repost').length, 0);
  assert.equal(적.적재기록보기(폴더, '2026-11-02/SHIFT_줄.jsonl').sha256, 'a'.repeat(64));
});

/* ── Wave 2 r4 최종 무결성 마감 ─────────────────────────────── */

const DB본문 = (폴더) => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  try { return db.prepare('SELECT body FROM events').all().map((x) => x.body).join('\n'); } finally { db.close(); }
};

test('[r4 P1-1] 반박 실증의 단위비용과 만기 사건의 공개조회 하위 칸은 허용 칸만 SQLite · JSONL · 뷰에 남는다', async (t) => {
  const 폴더 = 임시(t);
  const 줄 = (이름, xs) => fs.writeFileSync(path.join(폴더, 이름), xs.map((x) => JSON.stringify(x)).join('\n') + '\n');
  줄('signals.jsonl', [
    { ev: 'registered', signal_id: 'sg_r4a', 날짜: '2026-11-01', at: 'x', 신호: { 제목: '옛 신호', url: 'https://r4a.example.com/', 제작사: 'r4', first_published_at: '2026-11-01', discovered_at: '2026-11-01', 관측창: { d10_due: '2026-11-11', d30_due: '2026-12-01' } } },
    { ev: 'check', signal_id: 'sg_r4a', 회차: 'D10', key: 'sg_r4a#D10', due: '2026-11-11', 날짜: '2026-11-11', 결과: '관측 불가',
      공개조회: { 상태: '측정 불가', 외부호출수: 1, 결과수: 3, 유지비율: 0.4, 조회일: '2026-11-11', 사유코드: 'HTTP_403', 원본: { 비밀: 'pq-raw-leak' }, 덧: 'pq-extra-leak',
        주소: 'https://api.npmjs.org/x?token=PQTOK', 측정가능: { 중첩: 'pq-nested-leak' }, 기준값: 'pq-str-leak' } },
  ]);
  줄('opportunities.jsonl', [{ ev: 'rebuttal', opportunity_id: 'op_r4a', 날짜: '2026-11-03', at: 'x', 반박: {
    rebuttal_id: 'rb_r4a', 유형: '더 싼 대안', 판정: '불성립',
    실증: [
      { 유형: '원가 역산', 단위비용: { 금액: 1200, 통화: 'KRW', 단위: '건', 기준: '1회 편집', 요약: '편집 단가', 설명: 'uc-desc-leak', 첨부: { x: 'uc-nested-leak' } } },
      { 유형: '대체재 비교', 단위비용: 9900 },
      { 유형: '대체재 비교', 단위비용: '월 9,900원 정액' },
      { 유형: '대체재 비교', 단위비용: { 메모: 'uc-only-leak' } },
    ],
  } }]);
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-04' }); // 첫 쓰기에서 구 JSONL을 들인다
  const 글 = DB본문(폴더) + 모든글(폴더);
  for (const 금지 of ['pq-raw-leak', 'pq-extra-leak', 'PQTOK', 'pq-nested-leak', 'pq-str-leak', 'uc-desc-leak', 'uc-nested-leak', 'uc-only-leak']) assert.ok(!글.includes(금지), `${금지}가 남았다`);
  const 실증 = 읽기(폴더, 'opportunities.jsonl').find((e) => e.ev === 'rebuttal').반박.실증;
  assert.deepEqual(실증[0].단위비용, { 금액: 1200, 통화: 'KRW', 단위: '건', 기준: '1회 편집', 요약: '편집 단가' });
  assert.equal(실증[1].단위비용, 9900);
  assert.equal(실증[2].단위비용, '월 9,900원 정액');
  assert.equal(실증[3].단위비용, undefined, '허용 칸이 하나도 없는 단위비용은 버린다');
  const q = 읽기(폴더, 'signals.jsonl').find((e) => e.ev === 'check').공개조회;
  assert.deepEqual(q, { 상태: '측정 불가', 사유코드: 'HTTP_403', 외부호출수: 1, 결과수: 3, 유지비율: 0.4, 조회일: '2026-11-11', 주소: 'https://api.npmjs.org/x' });
  // 함수 자체도 여러 번 해도 같은 값.
  assert.deepEqual(적.만기공개조회정제(적.만기공개조회정제(q)), q);
  assert.equal(적.단위비용정제({ 설명: 'x' }), null);
});

test('[r4 P1-2] 구 SHIFT 원장 이관은 정제된 url_norm으로 묶음키를 새로 지어, 인증 쿼리가 든 옛 묶음키와 상관없이 정제된 주소를 다시 적재하면 1건으로 묶인다', async (t) => {
  const 폴더 = 임시(t);
  fs.writeFileSync(path.join(폴더, 'signals.jsonl'), `${JSON.stringify({ ev: 'registered', signal_id: 'sg_r4b', 날짜: '2026-11-01', at: 'x', 신호: {
    묶음키: 'old.example.com/a?SAMLResponse=SAMLK1&id=3|메이커|2026-11-01', 제목: '옛 신호', url: 'https://old.example.com/a?SAMLResponse=SAMLK1&id=3',
    url_norm: 'old.example.com/a?SAMLResponse=SAMLK1&id=3', 제작사: '메이커', first_published_at: '2026-11-01', 최초공개일미상: false, discovered_at: '2026-11-01',
  } })}\n`);
  // 이관 전 읽기(옛원장읽기)도 같은 묶음키를 본다.
  const 미리 = 적.원장읽기(폴더).signals.find((e) => e.ev === 'registered');
  assert.equal(미리.신호.묶음키, 'old.example.com/a?id=3|메이커|2026-11-01');
  const r = await 적.적재([신제품줄(9, { url: 'https://old.example.com/a?id=3', 제작사: '메이커', first_published_at: '2026-11-01', 제목: '옛 신호 재적재' })], { 상태폴더: 폴더, 날짜: '2026-11-02' });
  assert.equal(r.요약.신호새로, 0, '정제된 주소 재적재가 새 신호가 됐다');
  assert.equal(r.요약.전재묶음, 1);
  const v = 적.뷰짓기(폴더);
  assert.equal(v.신호.size, 1);
  assert.equal(v.신호.get('sg_r4b').묶음키, 'old.example.com/a?id=3|메이커|2026-11-01');
  assert.ok(!(DB본문(폴더) + 모든글(폴더)).includes('SAMLK1'));
});

test('[r4 P1-A] 메타 키만 든 빈 관측 줄과 외부 호출 0회 조기 반환(미지원 등록소)은 D10을 소진하지 않고 관측대기로 둔다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1, { 패키지: { registry: 'crates', name: 'r4-crate' } })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  const { DatabaseSync } = require('node:sqlite');
  const 체크수 = () => { const d = new DatabaseSync(path.join(폴더, 'shift_state.sqlite')); try { return d.prepare('SELECT COUNT(*) AS n FROM checks').get().n; } finally { d.close(); } };
  const 빈관측 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, 관측: new Map([[sid, { signal_id: sid, 회차: 'D10', 날짜: '2026-11-11' }]]) });
  assert.equal(빈관측.처리.length, 0, '메타 키만 든 관측으로 D10을 확정했다');
  assert.equal(빈관측.관측대기.length, 1);
  let 부름 = 0;
  const f = async () => { 부름 += 1; throw new Error('불렸으면 안 된다'); };
  const 조회 = await 적.공개조회({ registry: 'crates', name: 'r4-crate' }, { 부터: '2026-11-01', 까지: '2026-11-11', fetch: f });
  assert.equal(조회.외부호출수, 0);
  assert.equal((await 적.공개조회({ registry: 'npm', name: 'x' }, { 부터: '2026-11-01', 까지: '2026-11-11', fetch: async () => ({ ok: false, status: 500 }) })).외부호출수, 1);
  const 영회 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f });
  assert.equal(부름, 0);
  assert.equal(영회.처리.length, 0, '외부 호출 0회 조기 반환으로 「관측 불가」를 확정했다');
  assert.deepEqual(영회.관측대기.map((x) => [x.signal_id, x.회차]), [[sid, 'D10']]);
  assert.equal(체크수(), 0, 'UNIQUE(signal_id, D10)을 소진했다');
  // 관측없음확정이면 확정하고, 만기 사건의 공개조회에 외부호출수 0이 남는다.
  const 확정 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측없음확정: true });
  assert.deepEqual(확정.처리.map((p) => [p.회차, p.결과]), [['D10', '관측 불가']]);
  assert.equal(읽기(폴더, 'signals.jsonl').find((e) => e.ev === 'check').공개조회.외부호출수, 0);
});

test('[r4 P1-C] 바깥손님근거의 조직 · 출처유형 · url · 날짜가 글이 아니면({} · 숫자 · 배열) 인정하지 않고, 정제 뒤 0건이면 승격을 거절한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 나쁜들 = [{ 조직: {}, 출처유형: {}, 날짜: '2026-11-02' }, { 조직: ['빵집'], 출처유형: 7, 날짜: '2026-11-02', url: {} }, { 조직: '   ', 출처유형: '후기', 날짜: '2026-11-02' }, { 조직: '빵집', 출처유형: '후기', 날짜: { y: 2026 } }];
  const 정제 = 적.바깥손님근거정제(나쁜들);
  assert.deepEqual(정제, [{ 날짜: '2026-11-02' }, { 날짜: '2026-11-02' }, { 출처유형: '후기', 날짜: '2026-11-02' }, { 조직해시: 적.바깥손님근거정제([{ 조직: '빵집' }])[0].조직해시, 출처유형: '후기' }]);
  assert.ok(!JSON.stringify(정제).includes(적.해시('[object Object]', 16)));
  assert.deepEqual(만.유효바깥손님근거(나쁜들), []);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...통과근거(), 바깥손님근거: 나쁜들 }, 오늘: '2026-11-06' }),
    (e) => e.code === 'GATE_REFUSED' && /바깥 손님/.test(e.message));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  // 실제 글이면 인정한다.
  assert.equal(만.유효바깥손님근거([{ 조직: '빵집', 출처유형: '후기', 날짜: '2026-11-02' }]).length, 1);
});

test('[r4 P2-3] rsi_weights.json은 커밋 뒤 투영 한 곳에서만 SQLite의 최신 rsi_state를 단조 버전으로 쓴다(늦은 프로세스의 낡은 값이 덮지 못한다)', async (t) => {
  const 폴더 = 임시(t);
  const 소스 = fs.readFileSync(만기도구, 'utf8');
  assert.ok(!/json쓰기\(path\.join\(폴더, 뷰파일\.rsi\)/.test(소스), 'SHIFT만기추적.js가 rsi_weights.json을 따로 쓴다');
  await RSI판(폴더, 2, 0);
  const r = 만.rsi({ 상태폴더: 폴더, 실행: true });
  assert.equal(r.적용, true);
  const 정본 = 적.상태값읽기(폴더, 적.RSI상태키);
  const 파일 = path.join(폴더, 'rsi_weights.json');
  assert.deepEqual(적.json읽기(파일), 정본);
  const { DatabaseSync } = require('node:sqlite');
  const 메타 = (k) => { const d = new DatabaseSync(path.join(폴더, 'shift_state.sqlite')); try { return d.prepare('SELECT v FROM meta WHERE k = ?').get(k)?.v; } finally { d.close(); } };
  assert.ok(Number(메타('rsi_version')) >= 1);
  assert.equal(메타('rsi_projected_version'), 메타('rsi_version'));
  // 먼저 커밋한 느린 실행이 낡은 값을 파일에 썼다고 치자 — 다음 커밋 뒤 투영이 DB의 최신 값으로 되돌린다.
  적.json쓰기(파일, { 출처: { 큰출처: { 가중치: 99 } }, 마지막실행: { D10판정수: 0 } });
  await 적.적재([신제품줄(77)], { 상태폴더: 폴더, 날짜: '2026-11-12' });
  assert.deepEqual(적.json읽기(파일), 적.상태값읽기(폴더, 적.RSI상태키));
});

test('[r4 P2-5] 실험의 수정0회율은 0..100 범위만 받고, 벗어나면(150 · -1) INVALID_EXPERIMENT 종료 2다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [oid] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 근 = 통과근거();
  for (const 나쁜 of [150, -1, 100.5]) {
    assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, 실험: { ...근.실험, 수정0회율: 나쁜 } }, 오늘: '2026-11-06' }),
      (e) => e.code === 'INVALID_EXPERIMENT' && e.종료 === 2, String(나쁜));
  }
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  const ok = 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 근거: { ...근, 실험: { ...근.실험, 수정0회율: 100 } }, 오늘: '2026-11-06' });
  assert.equal(ok.으로, '제품 기획');
});

test('[r5 P1-1] url만 있고 url_norm 키가 없는 구 signals.jsonl 행도 이관 뒤 같은 항목을 다시 적재하면 1건으로 묶인다', async (t) => {
  const 폴더 = 임시(t);
  fs.writeFileSync(path.join(폴더, 'signals.jsonl'), `${JSON.stringify({ ev: 'registered', signal_id: 'sg_r5a', 날짜: '2026-11-01', at: 'x', 신호: {
    제목: '옛 신호', url: 'https://old5.example.com/a?id=3', 제작사: '메이커', first_published_at: '2026-11-01', 최초공개일미상: false, discovered_at: '2026-11-01',
  } })}\n`);
  const r = await 적.적재([신제품줄(5, { url: 'https://old5.example.com/a?id=3', 제작사: '메이커', first_published_at: '2026-11-01', 제목: '옛 신호' })], { 상태폴더: 폴더, 날짜: '2026-11-02' });
  assert.equal(r.요약.전재묶음, 1);
  assert.equal(r.요약.신호새로, 0, 'url_norm 키가 없는 구 행이 이관 뒤 묶이지 않았다');
  const v = 적.뷰짓기(폴더);
  assert.equal(v.신호.size, 1);
  assert.equal(v.신호.get('sg_r5a').url_norm, 'old5.example.com/a?id=3');
});

test('[r5 P1-1] 주소 없는 272자 제목 항목은 sqlite를 지우고 signals.jsonl에서 재이관한 뒤 다시 적재해도 같은 신호로 묶인다', async (t) => {
  const 폴더 = 임시(t);
  const 긴제목 = `긴 제목 ${'가나다라마바사아자차'.repeat(27)}`.slice(0, 272);
  assert.equal(긴제목.length, 272);
  const 항목 = () => 신제품줄(6, { url: undefined, 제목: 긴제목, 제작사: '긴제목사', first_published_at: '2026-11-01' });
  const r1 = await 적.적재([항목()], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r1);
  assert.ok(sid);
  for (const f of ['shift_state.sqlite', 'shift_state.sqlite-wal', 'shift_state.sqlite-shm']) fs.rmSync(path.join(폴더, f), { force: true });
  const r2 = await 적.적재([항목()], { 상태폴더: 폴더, 날짜: '2026-11-02' });
  assert.equal(r2.요약.전재묶음, 1);
  assert.equal(r2.요약.신호새로, 0, '200자로 잘린 제목으로 재이관한 묶음키가 적재 묶음키와 어긋났다');
  const 등록 = 읽기(폴더, 'signals.jsonl').filter((e) => e.ev === 'registered');
  assert.deepEqual(등록.map((e) => e.signal_id), [sid]);
});

test('[r5 P1-6] 내용 없는 관측(일별: [])은 외부 호출 0회여도 D10을 소진하지 않고 관측대기로 두며, 뒤에 실제 관측이 오면 그때 확정한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1, { 패키지: { registry: 'crates', name: 'r5-crate' } })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  const { DatabaseSync } = require('node:sqlite');
  const 체크수 = () => { const d = new DatabaseSync(path.join(폴더, 'shift_state.sqlite')); try { return d.prepare('SELECT COUNT(*) AS n FROM checks').get().n; } finally { d.close(); } };
  let 부름 = 0;
  const f = async () => { 부름 += 1; throw new Error('불렸으면 안 된다'); };
  const 빈 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측: new Map([[sid, { signal_id: sid, 일별: [] }]]) });
  assert.equal(부름, 0);
  assert.equal(빈.처리.length, 0, '빈 일별 배열로 D10을 확정했다');
  assert.equal(빈.관측대기.length, 1);
  assert.equal(체크수(), 0, 'UNIQUE(signal_id, D10)을 소진했다');
  // 값 수준 검증: 빈 글 · 빈 객체 · false 깃발 · 거짓 부정도 관측이 아니다.
  for (const 관 of [{ 마켓추세: '  ' }, { 직접실측: {} }, { 측정불가: false }, { 부정: { 해지: false } }, { 독립2차글: [] }, { 일별: [{ value: 'x' }] }]) {
    const 또 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측: new Map([[sid, { signal_id: sid, ...관 }]]) });
    assert.equal(또.처리.length, 0, JSON.stringify(관));
  }
  assert.equal(체크수(), 0);
  const 실 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측: new Map([[sid, { signal_id: sid, 독립2차글: 5, 실무정착: 1 }]]) });
  assert.equal(부름, 0);
  assert.equal(실.처리.length, 1);
  assert.deepEqual(실.처리.map((p) => [p.회차, p.결과]), [['D10', '생존 후보']]);
  assert.equal(체크수(), 1);
});

/* ── Wave 2 배포 전 재검수(Astra xhigh · Fable high) 회귀 ───────────── */

test('[W2 P0-1] 첫 이관이 NOT_FOUND로 되돌려진 뒤 상태 · 브리핑 · 투영맞추기가 옛 signals.jsonl을 0바이트로 비우지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const 옛줄 = { ev: 'registered', signal_id: 'sg_keep1', 날짜: '2026-11-01', at: 'x', 신호: { 제목: '남아야 할 옛 신호', url: 'https://old.example.com/keep', 출처: '레딧', discovered_at: '2026-11-01', first_published_at: '2026-11-01', 관측창: { d10_due: '2026-11-11', d30_due: '2026-12-01' } } };
  const 경로 = path.join(폴더, 'signals.jsonl');
  fs.writeFileSync(경로, JSON.stringify(옛줄) + '\n');
  const 원본 = fs.readFileSync(경로, 'utf8');
  await assert.rejects(() => Promise.resolve().then(() => 만.반박({ 상태폴더: 폴더, 기회: 'op_none', 입력: 유효반박(), 오늘: '2026-11-02' })), (e) => e.code === 'NOT_FOUND' || /NOT_FOUND|기회 가설이 없다/.test(String(e.message)));
  assert.ok(fs.existsSync(path.join(폴더, 'shift_state.sqlite')), '이관 롤백 뒤에도 빈 DB 파일은 남는다(시험 전제)');
  assert.equal(적.투영맞추기(폴더), false, '미이관 DB를 투영했다');
  const 돌려 = (도구, args) => spawnSync(process.execPath, [도구, ...args, '--상태폴더', 폴더], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } });
  const s = 돌려(적재도구, ['상태', '--json']);
  assert.equal(s.status, 0, s.stderr);
  const b = 돌려(만기도구, ['브리핑', '--json', '--오늘', '2026-11-02']);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(fs.readFileSync(경로, 'utf8'), 원본, '옛 signals.jsonl이 비워지거나 바뀌었다');
  assert.equal(읽기(폴더, 'signals.jsonl').length, 1);
  assert.equal(JSON.parse(s.stdout).신호.전체, 1, '상태는 옛 JSONL의 1건을 그대로 본다');
});

test('[W2 P0-2] UTF-8 BOM으로 시작하는 2행 옛 signals.jsonl을 이관해도 SQLite와 투영 JSONL에 2건이 온전히 남는다', async (t) => {
  const 폴더 = 임시(t);
  const 행 = (n) => ({ ev: 'registered', signal_id: `sg_bom${n}`, 날짜: '2026-11-01', at: 'x', 신호: { 제목: `BOM 신호 ${n}`, url: `https://bom${n}.example.com/a`, 출처: '레딧', discovered_at: '2026-11-01', first_published_at: '2026-11-01', 관측창: { d10_due: '2026-11-11', d30_due: '2026-12-01' } } });
  fs.writeFileSync(path.join(폴더, 'signals.jsonl'), '﻿' + [행(1), 행(2)].map((x) => JSON.stringify(x)).join('\r\n') + '\r\n');
  assert.equal(적.줄풀기(fs.readFileSync(path.join(폴더, 'signals.jsonl'))).length, 2);
  assert.equal(적.줄풀기('﻿{"a":1}\n﻿{"a":2}\n').length, 2, '각 줄 앞 BOM도 뗀다');
  await 적.적재([신제품줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-04' });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  const ids = db.prepare("SELECT body FROM events WHERE ledger = 'signals'").all().map((x) => JSON.parse(x.body).signal_id);
  db.close();
  assert.ok(ids.includes('sg_bom1') && ids.includes('sg_bom2'), `SQLite: ${ids}`);
  const 투영ids = 읽기(폴더, 'signals.jsonl').map((e) => e.signal_id);
  assert.ok(투영ids.includes('sg_bom1') && 투영ids.includes('sg_bom2'), `JSONL: ${투영ids}`);
});

test('[W2 Astra P1 · r5 P1-6] null만 든 배열은 관측이 아니고(D10 미소진), 별칭 키(독립2차글수 · 실무정착언급수)는 판정기가 실제로 읽어 생존 후보로 확정한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([신제품줄(1, { 패키지: { registry: 'crates', name: 'w2-crate' } })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  const { DatabaseSync } = require('node:sqlite');
  const 체크수 = () => { const d = new DatabaseSync(path.join(폴더, 'shift_state.sqlite')); try { return d.prepare("SELECT COUNT(*) AS n FROM checks WHERE stage = 'D10'").get().n; } finally { d.close(); } };
  const f = async () => { throw new Error('불렸으면 안 된다'); };
  const 널 = { 독립2차글: [null, null, null, null, null], 실무정착: [null] };
  assert.equal(만.유효관측인가(널), false);
  assert.equal(만.판정하기({ 관측창: {} }, 'D10', 널, null).프록시.독립2차글.값, '측정 불가', 'null 5개를 5건으로 셌다');
  for (const 죽은키 of [{ npm비율: 1.2 }, { 부정이탈수: 3 }, { 직접실측: { a: 1 } }, { 측정불가: true }, { 검색무응답: true }]) assert.equal(만.유효관측인가(죽은키), false, JSON.stringify(죽은키));
  const 빈 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측: new Map([[sid, { signal_id: sid, ...널 }]]) });
  assert.equal(빈.처리.length, 0);
  assert.equal(빈.관측대기.length, 1);
  assert.equal(체크수(), 0, 'null 배열로 D10을 소진했다');
  const 별칭 = { 독립2차글수: 5, 실무정착언급수: 1 };
  assert.equal(만.유효관측인가(별칭), true);
  const 실 = await 만.점검({ 상태폴더: 폴더, 오늘: '2026-11-11', 실행: true, fetch: f, 관측: new Map([[sid, { signal_id: sid, ...별칭 }]]) });
  assert.deepEqual(실.처리.map((p) => [p.회차, p.결과]), [['D10', '생존 후보']]);
  assert.equal(체크수(), 1);
  assert.equal(만.판정하기({ 관측창: {} }, 'D10', { 스토어추세: '상승', 독립2차글수: 6 }, null).결과, '생존 후보', '스토어추세 별칭도 상용 프록시로 읽는다');
});

test('[W2 Astra P1] 반박 관문은 정제한 뒤에 다시 본다: 안전URL이 지우는 출처 · 정제 뒤 빈 반증조건(인용 · 비밀만) · 빈 찾아본범위는 거절되고 완료 반박에 세지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const [id] = 기회ids(r);
  const 메일출처 = 'https://capcut.example.com/u/alice%40example.com/pricing';
  const 경우 = [
    [{ ...유효반박(), 실증: [{ 종류: '대체재 비교', 대체재: '캡컷 프로', 가격: 9900, 출처: 메일출처 }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '대체재 비교', 대체재: '캡컷 프로', 가격: 9900, 출처: 'https://user:pw@capcut.example.com/p' }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '실패 원문', url: 'https://forum.example.com/t/010-1234-5678', 날짜: '2026-11-01' }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '대체재 비교', 대체재: '"캡컷 프로"', 가격: 9900, 출처: 'https://capcut.example.com/pricing' }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '원가 역산', api: '"모델"', 단위: '"토큰"', 단가: 2, 건당사용량: 3, 건당원가: 6 }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 반증조건: '"블라인드 승률이 40% 미만이면 무너진다"' }, 'INVALID_NO_FALSIFIER'],
    [{ ...유효반박(), 반증조건: `sk-${'a'.repeat(24)}` }, 'INVALID_NO_FALSIFIER'],
    [{ ...유효반박(), 판정: '못 찾음', 찾아본범위: '「레딧과 X 검색」' }, 'INVALID_SCOPE'],
  ];
  for (const [입력, 코드] of 경우) {
    const v = 만.반박검증(입력);
    assert.equal(v.유효, false, JSON.stringify(입력));
    assert.equal(v.코드, 코드, JSON.stringify(입력));
    assert.throws(() => 만.반박({ 상태폴더: 폴더, 기회: id, 입력, 오늘: '2026-11-02' }), (e) => e.code === 코드 || new RegExp(코드).test(e.message));
  }
  assert.equal(적.뷰짓기(폴더).기회.get(id).반박.length, 0, '무효 반박이 완료 반박으로 셌다');
  assert.equal(만.반박검증(유효반박()).유효, true, '정상 반박은 그대로 지난다');
});

test('[W2 Astra P1] URL 인코딩 이메일(alice%40 · 이중 alice%2540)이 든 주소는 안전URL · 정규URL · 묶음키 · 적재 · 판 다리 참고 주소 어디에도 남지 않는다', async (t) => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://maker1.example.com/u/alice%40example.com/launch', 'https://maker1.example.com/u/alice%2540example.com/launch', 'https://maker1.example.com/launch?q=alice%2540example.com',
    'https://maker1.example.com/p/900101-1234567', 'https://maker1.example.com/p/01012345678']) {
    assert.equal(스냅샷.안전URL(u), null, u);
    assert.equal(적.정규URL(u), null, u);
    assert.ok(!/alice|900101|01012345678/.test(적.묶음키({ url: u, 제작사: '메이커1', first_published_at: '2026-11-01', 제목: '숏폼 자동 편집 모델 1' })), u);
  }
  assert.equal(스냅샷.안전URL('https://maker1.example.com/launch?q=ai'), 'https://maker1.example.com/launch?q=ai');
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A'), 증거줄('가게B')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 적.적재([돌파줄(1, { url: 'https://maker1.example.com/u/alice%2540example.com/launch' })], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [id] = 기회ids(r);
  만.반박({ 상태폴더: 폴더, 기회: id, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 다리 = 만.전이({ 상태폴더: 폴더, 기회: id, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-06' }).판다리;
  assert.ok(!/alice/.test(JSON.stringify(다리)), JSON.stringify(다리.장초안['참고할 최고 사례']));
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  const 본문 = db.prepare('SELECT body FROM events').all().map((x) => x.body).join('\n');
  db.close();
  assert.ok(!/alice/.test(본문 + 모든글(폴더)), '원장 · 투영에 인코딩된 이메일이 남았다');
});

test('[W2 Astra P1] 매일동기화: 하루 멈췄다 돌아와도 D10 당일 폴더의 SHIFT_관측.jsonl(최근 14일)을 읽어 생존 후보로 확정한다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1)], { 상태폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  fs.mkdirSync(path.join(원천, '2026-11-11'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-11-11', 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: sid, 독립2차글: 5, 실무정착: 1 }) + '\n');
  // 15일보다 오래된 폴더의 관측은 보지 않는다(밀린 창 14일).
  fs.mkdirSync(path.join(원천, '2026-10-20'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-10-20', 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: 'sg_old', 독립2차글: 9 }) + '\n');
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 결과 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-12T12:00:00+09:00'));
  assert.equal(결과.상태, '정상', JSON.stringify(결과));
  assert.equal(결과.점검, 1, JSON.stringify(결과));
  const 체크 = 읽기(상태폴더, 'signals.jsonl').filter((e) => e.ev === 'check' && e.signal_id === sid);
  assert.deepEqual(체크.map((e) => [e.회차, e.결과]), [['D10', '생존 후보']]);
});

test('[W2 Astra P1] 매일동기화: 같은 날 SHIFT_줄.jsonl에 B 한 줄이 덧붙어 다시 돌아도 B만 새로 등록하고 A의 전재수는 0 그대로다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, JSON.stringify(신제품줄(1)) + '\n');
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 첫 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(첫.적재, 1, JSON.stringify(첫));
  fs.appendFileSync(파일, JSON.stringify(신제품줄(2)) + '\n');
  const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(둘.적재, 1, `새 줄만 세야 한다: ${JSON.stringify(둘)}`);
  assert.equal(둘.적재요약.신호새로, 1);
  assert.equal(둘.적재요약.전재묶음, 0, 'A를 다시 전재로 셌다');
  const v = 적.뷰짓기(상태폴더);
  const 신호들 = [...v.신호.values()];
  assert.equal(신호들.length, 2);
  assert.deepEqual(신호들.map((s) => s.전재수), [0, 0]);
  // 같은 파일 그대로면 통째로 건너뛴다.
  const 셋 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(셋.적재, 0);
  // 같은 줄이 파일 안에서 두 번 나오면 둘째도 따로 센다(출현 순번).
  fs.appendFileSync(파일, JSON.stringify(신제품줄(1)) + '\n');
  const 넷 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(넷.적재, 1);
  assert.equal(적.뷰짓기(상태폴더).신호.get(신호들[0].signal_id).전재수, 1);
});

test('[W2 Astra P1] 미확인(공식: false · 미지정) 숏폼 정책 신호는 당일 정책 경보 · 긴급 브리핑 없이 거품 검증으로 간다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 적.적재([
    { 종류: '신호', 유형: '숏폼 정책', 플랫폼: '유튜브 쇼츠', 제목: '쇼츠 수익화 정책에 대한 개인 예상', url: 'https://blog.example.com/guess', 공식: false },
    { 종류: '신호', 유형: '숏폼 정책', 플랫폼: '틱톡', 제목: '틱톡 정책이 바뀐다는 소문', url: 'https://blog.example.com/rumor' },
  ], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r.요약.정책경보, 0);
  assert.equal(r.요약.거품검증, 2);
  assert.equal(읽기(폴더, 'policy_alerts.jsonl').length, 0);
  assert.deepEqual([...적.뷰짓기(폴더).신호.values()].map((s) => s.경로), ['거품 검증', '거품 검증']);
  const b = 만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-01' });
  assert.equal(b.긴급예외, 0);
  assert.equal(b.항목.filter((x) => x.까닭 === '당일 숏폼 정책 변경').length, 0);
  // 공식확인: true 별칭도 공식으로 본다.
  const r2 = await 적.적재([{ 종류: '신호', 유형: '숏폼 정책', 플랫폼: '틱톡', 제목: '틱톡 AI 라벨 정책 공지', url: 'https://newsroom.tiktok.example/label', 공식확인: true }], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(r2.요약.정책경보, 1);
});

test('[Astra r2 P1 #5] 기본 키가 빈 배열([])이어도 같은 줄의 유효한 별칭(독립2차글수 · 실무정착언급수)으로 판정해 생존 후보로 확정한다', () => {
  const 관측 = { 독립2차글: [], 독립2차글수: 5, 실무정착: [], 실무정착언급수: 1 };
  const r = 만.판정하기({ 관측창: {} }, 'D10', 관측, null);
  assert.equal(r.프록시.독립2차글.값, 5);
  assert.equal(r.프록시.실무정착.값, 1);
  assert.equal(r.결과, '생존 후보');
  assert.equal(만.판정하기({ 관측창: {} }, 'D10', { 마켓추세: '  ', 스토어추세: '상승', 독립2차글수: 5 }, null).결과, '생존 후보', '빈 마켓추세가 스토어추세 별칭을 가렸다');
});

test('[Astra r2 P1 #13] 매일동기화: 11-13 폴더의 회차 없는 관측 1줄로 D10을 확정한 뒤 새 관측 없이 11-27에 돌려도 D30은 관측대기에 남고 살아남은 것으로 확정하지 않는다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  const 창 = 적.뷰짓기(상태폴더).신호.get(sid).관측창;
  assert.deepEqual([창.지연발견, 창.d10_due, 창.d30_due], [true, '2026-11-13', '2026-11-27']);
  fs.mkdirSync(path.join(원천, '2026-11-13'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-11-13', 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: sid, 독립2차글: 5, 실무정착: 1 }) + '\n');
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 첫 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-13T12:00:00+09:00'));
  assert.equal(첫.점검, 1, JSON.stringify(첫));
  const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-27T12:00:00+09:00'));
  assert.equal(둘.상태, '정상', JSON.stringify(둘));
  assert.equal(둘.점검, 0, `11-13 관측을 D30에 다시 썼다: ${JSON.stringify(둘)}`);
  assert.equal(둘.관측대기, 1);
  const 체크 = 읽기(상태폴더, 'signals.jsonl').filter((e) => e.ev === 'check' && e.signal_id === sid);
  assert.deepEqual(체크.map((e) => [e.회차, e.결과]), [['D10', '생존 후보']]);
  // 회차 없는 관측도 관측일이 due 이상이면(11-27 폴더) D30에 쓴다.
  fs.mkdirSync(path.join(원천, '2026-11-27'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-11-27', 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: sid, 독립2차글: 6, 실무정착: 2 }) + '\n');
  const 셋 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-27T13:00:00+09:00'));
  assert.equal(셋.점검, 1, JSON.stringify(셋));
  assert.equal(적.뷰짓기(상태폴더).신호.get(sid).점검.D30.결과, '살아남은 것');
});

test('[Astra r2 P1 #11] 반박 관문: 반증조건은 가림표 · 공백을 뺀 실글자 4자 이상(「가[메일]나다」 3자 거절), 글 칸에 {}를 넣으면 「[object Object]」로 지나가지 않는다', () => {
  const 경우 = [
    [{ ...유효반박(), 반증조건: '가[메일]나다' }, 'INVALID_NO_FALSIFIER'],
    [{ ...유효반박(), 반증조건: '가 [가림] 나 다' }, 'INVALID_NO_FALSIFIER'],
    [{ ...유효반박(), 반증조건: {} }, 'INVALID_NO_FALSIFIER'],
    [{ ...유효반박(), 실증: [{ 종류: '대체재 비교', 대체재: {}, 가격: 9900, 출처: 'https://capcut.example.com/pricing' }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '대체재 비교', 대체재: '캡컷 프로', 가격: 9900, 출처: {} }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '원가 역산', api: {}, 단위: '토큰', 단가: 2, 건당사용량: 3, 건당원가: 6 }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 실증: [{ 종류: '원가 역산', api: '모델', 단위: {}, 단가: 2, 건당사용량: 3, 건당원가: 6 }] }, 'INVALID_GENERIC_REBUTTAL'],
    [{ ...유효반박(), 판정: '못 찾음', 찾아본범위: {} }, 'INVALID_SCOPE'],
    [{ ...유효반박(), 판정: '못 찾음', 찾아본범위: ['레딧'] }, 'INVALID_SCOPE'],
  ];
  for (const [입력, 코드] of 경우) {
    const v = 만.반박검증(입력);
    assert.equal(v.유효, false, JSON.stringify(입력));
    assert.equal(v.코드, 코드, JSON.stringify(입력));
  }
  assert.equal(만.반박검증({ ...유효반박(), 반증조건: '가[메일]나다라' }).유효, true, '실글자 4자는 받는다');
  assert.equal(만.반박검증({ ...유효반박(), 판정: '못 찾음', 찾아본범위: '레딧과 X 검색' }).유효, true);
});

test('[Astra r2 P1 #12] 이미 이관된 SQLite에 구버전 인코딩 이메일 주소 행이 남아 있어도 쓰기 · 투영 · 묶음키 · 판 다리 참고 주소 어디에도 이메일이 새지 않는다', async (t) => {
  const 폴더 = 임시(t);
  await 적.적재([증거줄('가게A'), 증거줄('가게B')], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const r = await 적.적재([돌파줄(1)], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  const [sid] = 등록id(r);
  const [id] = 기회ids(r);
  // 구버전이 남긴 꼴: 이관이 끝난 events 행의 신호 url · url_norm · 묶음키에 인코딩된 이메일이 그대로 있다.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(폴더, 'shift_state.sqlite'));
  const 행 = db.prepare("SELECT seq, body FROM events WHERE ledger = 'signals'").all().find((x) => { const b = JSON.parse(x.body); return b.ev === 'registered' && b.signal_id === sid; });
  const 몸 = JSON.parse(행.body);
  몸.신호.url = 'https://maker1.example.com/u/alice%40example.com/launch';
  몸.신호.url_norm = 'maker1.example.com/u/alice%40example.com/launch';
  몸.신호.묶음키 = 'maker1.example.com/u/alice%40example.com/launch|메이커1|2026-11-01';
  db.prepare('UPDATE events SET body = ? WHERE seq = ?').run(JSON.stringify(몸), 행.seq);
  db.close();
  // 쓰기(새 적재) → 투영
  await 적.적재([신제품줄(9)], { 상태폴더: 폴더, 날짜: '2026-11-02' });
  const 신호 = 적.뷰짓기(폴더).신호.get(sid);
  assert.ok(신호, '신호가 사라졌다');
  assert.ok(!/alice/.test(JSON.stringify(신호)), `뷰 · 묶음키에 이메일이 남았다: ${신호.묶음키}`);
  assert.ok(!/alice/.test(모든글(폴더)), '투영 JSONL에 이메일이 남았다');
  // 판 다리 참고 주소
  만.반박({ 상태폴더: 폴더, 기회: id, 입력: 유효반박(), 오늘: '2026-11-03' });
  const 다리 = 만.전이({ 상태폴더: 폴더, 기회: id, 상태: '제품 기획', 근거: 통과근거(), 오늘: '2026-11-06' }).판다리;
  assert.ok(!/alice/.test(JSON.stringify(다리)), JSON.stringify(다리.장초안['참고할 최고 사례']));
  assert.ok(!/alice/.test(모든글(폴더)), '전이 뒤 투영 JSONL에 이메일이 남았다');
});

test('[Astra r2 P1 #14] 구버전 DB(ingested_files만 · ingested_lines 비어 있음)와 옛 적재기록.json 경로 모두, 당일 파일에 B를 덧붙여 재동기화해도 B만 새로 들고 A 전재수 · 동결 흔적은 늘지 않는다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const { DatabaseSync } = require('node:sqlite');
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 동결줄 = { 종류: '신호', 제목: 'AI 집사 로봇 양산 계획', url: 'https://robot.example.com/launch', 유형: '신제품' };
  const 준비 = (이름) => {
    const 뿌리폴더 = path.join(임시(t), 이름);
    const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
    const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, [신제품줄(1), 동결줄].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return { 상태폴더, 원천, 파일 };
  };
  const 확인 = async ({ 상태폴더, 원천, 파일 }, 경로) => {
    fs.appendFileSync(파일, JSON.stringify(신제품줄(2)) + '\n');
    const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
    assert.equal(둘.상태, '정상', `${경로}: ${JSON.stringify(둘)}`);
    assert.equal(둘.적재, 1, `${경로}: 새 줄 B만 세야 한다 ${JSON.stringify(둘)}`);
    assert.equal(둘.적재요약.신호새로, 1, 경로);
    assert.equal(둘.적재요약.전재묶음, 0, `${경로}: A를 다시 전재로 셌다`);
    assert.equal(둘.적재요약.동결, 0, `${경로}: 동결 줄을 다시 적었다`);
    const v = 적.뷰짓기(상태폴더);
    assert.equal(v.신호.size, 2, 경로);
    assert.deepEqual([...v.신호.values()].map((s) => s.전재수), [0, 0], 경로);
    assert.equal(v.동결.length, 1, 경로);
    // 다음부터는 줄 기록(ingested_lines)으로 입구에서 바로 건너뛴다.
    fs.appendFileSync(파일, '\n');
    const 셋 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
    assert.equal(셋.적재, 0, `${경로}: ${JSON.stringify(셋)}`);
    assert.deepEqual([...적.뷰짓기(상태폴더).신호.values()].map((s) => s.전재수), [0, 0], 경로);
  };
  // ① 구버전 DB: ingested_files에는 파일 행이 있고 ingested_lines는 비어 있다.
  const 가 = 준비('old-db');
  const 첫 = await SHIFT단계({ SHIFT상태: 가.상태폴더, SHIFT원천: 가.원천 }, 때);
  assert.equal(첫.적재요약.신호새로, 1, JSON.stringify(첫));
  const db = new DatabaseSync(path.join(가.상태폴더, 'shift_state.sqlite'));
  db.exec('DELETE FROM ingested_lines');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ingested_files').get().n, 1);
  db.close();
  await 확인(가, '구버전 DB');
  // ② 옛 적재기록.json: 파일 기록 없이 적재한 원장 + 날 → 해시 16자 기록만 있다.
  const 나 = 준비('old-record');
  const buf = fs.readFileSync(나.파일);
  await 적.적재(적.줄풀기(buf.toString('utf8')), { 상태폴더: 나.상태폴더, 날짜: '2026-11-01' });
  fs.writeFileSync(path.join(나.상태폴더, '적재기록.json'), JSON.stringify({ '2026-11-01': require('node:crypto').createHash('sha256').update(buf).digest('hex').slice(0, 16) }));
  assert.equal(적.적재기록보기(나.상태폴더, '2026-11-01/SHIFT_줄.jsonl'), null);
  await 확인(나, '옛 적재기록.json');
  // 파일기록 없는 직접 적재의 같은 줄은 예전처럼 전재로 센다.
  const 직접 = await 적.적재([신제품줄(1)], { 상태폴더: 나.상태폴더, 날짜: '2026-11-01' });
  assert.equal(직접.요약.전재묶음, 1);
});

test('[Astra r2 P1 #15] 미확인(공식: false)으로 먼저 든 정책 신호를 공식: true로 다시 넣으면 당일 정책 경보 1건 · 긴급 브리핑 1건이 서고, 또 넣어도 경보는 1건이며 신호는 중복 등록되지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const 정책 = { 종류: '신호', 유형: '숏폼 정책', 플랫폼: '유튜브 쇼츠', 제목: '쇼츠 AI 라벨 의무화 정책', url: 'https://blog.youtube.example/label' };
  const 첫 = await 적.적재([{ ...정책, 공식: false }], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(첫.요약.정책경보, 0);
  const [sid] = 등록id(첫);
  assert.equal(읽기(폴더, 'policy_alerts.jsonl').length, 0);
  assert.equal(만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-01' }).긴급예외, 0);
  const 둘 = await 적.적재([{ ...정책, 공식: true }], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(둘.요약.정책경보, 1);
  assert.equal(둘.요약.신호새로, 0);
  assert.deepEqual(둘.사건.policy.map((a) => [a.signal_id, a.공식확인]), [[sid, true]]);
  const 셋 = await 적.적재([{ ...정책, 공식확인: true }], { 상태폴더: 폴더, 날짜: '2026-11-01' });
  assert.equal(셋.요약.정책경보, 0, '공식 경보를 두 번 냈다');
  const 경보 = 읽기(폴더, 'policy_alerts.jsonl');
  assert.equal(경보.length, 1);
  assert.equal(경보[0].signal_id, sid);
  const v = 적.뷰짓기(폴더);
  assert.equal(v.신호.size, 1, '신호가 중복 등록됐다');
  assert.equal(v.신호.get(sid).경로, '정책 경보');
  assert.ok(!v.대기열.올림.some((x) => x.signal_id === sid), '정책 경보 신호가 거품 검증 대기열에 남았다');
  const b = 만.브리핑({ 상태폴더: 폴더, 오늘: '2026-11-01' });
  assert.equal(b.긴급예외, 1);
  assert.equal(b.항목.filter((x) => x.까닭 === '당일 숏폼 정책 변경').length, 1);
});

test('[Astra r2 추가 P1 · Fable r2 P2-3] 적재 CLI --입력: UTF-8 BOM으로 시작하는 2행 JSONL도 깨진줄 0 · 등록 2건 · 종료 0이다', (t) => {
  const 폴더 = 임시(t);
  const 입력 = path.join(폴더, 'bom.jsonl');
  fs.writeFileSync(입력, '﻿' + [신제품줄(1), 신제품줄(2)].map((x) => JSON.stringify(x)).join('\r\n') + '\r\n', 'utf8');
  const 상태 = path.join(폴더, 'state');
  const r = spawnSync(process.execPath, [적재도구, '적재', '--입력', 입력, '--상태폴더', 상태, '--날짜', '2026-11-01', '--시뮬레이션허용', '--json'], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } });
  assert.equal(r.status, 0, r.stderr);
  const 요약 = JSON.parse(r.stdout).요약;
  assert.equal(요약.깨진줄, 0);
  assert.equal(요약.신호새로, 2);
  assert.equal(적.뷰짓기(상태).신호.size, 2);
});

test('[Astra r3 P1-4] 반박 관문: 반증조건은 실제 글자 · 숫자 코드포인트로 센다(「📉📉」 「📉📉📉📉」 「----」 거절, 「10% 미만」은 4자로 통과)', () => {
  for (const 반증조건 of ['📉📉', '📉📉📉📉', '----', '....']) {
    const v = 만.반박검증({ ...유효반박(), 반증조건 });
    assert.equal(v.유효, false, 반증조건);
    assert.equal(v.코드, 'INVALID_NO_FALSIFIER', 반증조건);
  }
  assert.equal(만.반박검증({ ...유효반박(), 반증조건: '10% 미만' }).유효, true, '「10% 미만」은 글자 · 숫자 4자다');
  assert.equal(만.반박검증({ ...유효반박(), 반증조건: '가[메일]나다' }).유효, false);
});

test('[Astra r3 P1-6] CLI 점검 --관측 <…>/2026-11-13/SHIFT_관측.jsonl은 상위 폴더 날을 관측일로 추론해 11-27 D30을 확정하지 않는다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  const 창 = 적.뷰짓기(상태폴더).신호.get(sid).관측창;
  assert.deepEqual([창.d10_due, 창.d30_due], ['2026-11-13', '2026-11-27']);
  const 관측파일 = path.join(뿌리폴더, '원천', '2026-11-13', 'SHIFT_관측.jsonl');
  fs.mkdirSync(path.dirname(관측파일), { recursive: true });
  fs.writeFileSync(관측파일, JSON.stringify({ signal_id: sid, 독립2차글: 5, 실무정착: 1 }) + '\n');
  // 검수 Astra r4 P1-5: 관측읽기는 키마다 관측일 오름차순 배열을 돌려준다.
  assert.deepEqual(만.관측읽기(관측파일).get(sid).map((x) => x.관측일), ['2026-11-13']);
  const 돌림 = (오늘) => spawnSync(process.execPath, [만기도구, '점검', '--상태폴더', 상태폴더, '--오늘', 오늘, '--관측', 관측파일, '--실행', '--json'], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } });
  const 첫 = 돌림('2026-11-13');
  assert.equal(첫.status, 0, 첫.stderr);
  assert.deepEqual(JSON.parse(첫.stdout).처리.map((x) => [x.회차, x.결과]), [['D10', '생존 후보']]);
  const 둘 = 돌림('2026-11-27');
  assert.equal(둘.status, 0, 둘.stderr);
  const j = JSON.parse(둘.stdout);
  assert.equal(j.처리.length, 0, `11-13 관측으로 D30을 확정했다: ${둘.stdout}`);
  assert.deepEqual(j.관측대기.map((x) => [x.signal_id, x.회차]), [[sid, 'D30']]);
  assert.equal(적.뷰짓기(상태폴더).신호.get(sid).점검.D30, undefined);
});

test('[Astra r3 P1-7] 매일동기화: 11-13 생존 · 11-27 해지 관측을 11-27에 처음 동기화하면 D10은 11-13 관측으로 생존 후보, D30은 11-27 관측으로 서랍행이다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  for (const [d, 관] of [['2026-11-13', { 독립2차글: 5, 실무정착: 1 }], ['2026-11-27', { 부정: { 해지: true } }]]) {
    fs.mkdirSync(path.join(원천, d), { recursive: true });
    fs.writeFileSync(path.join(원천, d, 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: sid, ...관 }) + '\n');
  }
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 결과 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-27T12:00:00+09:00'));
  assert.equal(결과.상태, '정상', JSON.stringify(결과));
  assert.equal(결과.점검, 2, JSON.stringify(결과));
  const 체크 = 읽기(상태폴더, 'signals.jsonl').filter((e) => e.ev === 'check' && e.signal_id === sid);
  assert.deepEqual(체크.map((e) => [e.회차, e.결과]).sort(), [['D10', '생존 후보'], ['D30', '서랍행']]);
  // 헬퍼: 11-13만 있으면 D10은 생존 관측, D30은 관측 없음.
  const s = 적.뷰짓기(상태폴더).신호.get(sid);
  const 표 = new Map([[sid, [{ signal_id: sid, 독립2차글: 5, 실무정착: 1, 관측일: '2026-11-13' }]]]);
  assert.equal(만.회차관측고르기(표, s, 'D10', '2026-11-13').관측일, '2026-11-13');
  assert.equal(만.회차관측고르기(표, s, 'D30', '2026-11-27'), null);
});

test('[Astra r3 P1-8] 구버전 DB · 옛 적재기록.json 경로 모두, 병목 A(열림)가 시장 해결됨으로 바뀐 뒤 당일 파일에 신호 B를 덧붙여 재동기화해도 적재 1 · A는 시장 해결됨 그대로다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const { DatabaseSync } = require('node:sqlite');
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 병목줄 = { ...증거줄('가게A'), 상태: '열림' };
  const 준비 = (이름) => {
    const 뿌리폴더 = path.join(임시(t), 이름);
    const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
    const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, JSON.stringify(병목줄) + '\n');
    return { 상태폴더, 원천, 파일 };
  };
  const 해결 = (상태폴더) => {
    const v = 적.뷰짓기(상태폴더);
    assert.equal(v.병목.size, 1);
    const [bid] = [...v.병목.keys()];
    assert.equal(v.병목.get(bid).상태, '열림');
    적.원장트랜잭션(상태폴더, (tx) => tx.덧붙이기('bottlenecks', [{ ev: 'status', bottleneck_id: bid, 상태: '시장 해결됨', 원천id: '운영', 날짜: '2026-11-01', at: 'x' }]));
    assert.equal(적.뷰짓기(상태폴더).병목.get(bid).상태, '시장 해결됨');
    return bid;
  };
  const 확인 = async ({ 상태폴더, 원천, 파일 }, bid, 경로) => {
    const 앞status = 읽기(상태폴더, 'bottlenecks.jsonl').filter((e) => e.ev === 'status').length;
    fs.appendFileSync(파일, JSON.stringify(신제품줄(2)) + '\n');
    const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
    assert.equal(둘.상태, '정상', `${경로}: ${JSON.stringify(둘)}`);
    assert.equal(둘.적재, 1, `${경로}: 새 줄 B만 세야 한다 ${JSON.stringify(둘)}`);
    assert.equal(둘.적재요약.신호새로, 1, 경로);
    const v = 적.뷰짓기(상태폴더);
    assert.equal(v.병목.get(bid).상태, '시장 해결됨', `${경로}: 해결된 병목을 열림으로 되돌렸다`);
    assert.equal(읽기(상태폴더, 'bottlenecks.jsonl').filter((e) => e.ev === 'status').length, 앞status, `${경로}: status를 다시 적었다`);
  };
  // ① 구버전 DB: ingested_files 행만 있고 ingested_lines는 비어 있다.
  const 가 = 준비('old-db');
  const 첫 = await SHIFT단계({ SHIFT상태: 가.상태폴더, SHIFT원천: 가.원천 }, 때);
  assert.equal(첫.적재, 1, JSON.stringify(첫));
  const db = new DatabaseSync(path.join(가.상태폴더, 'shift_state.sqlite'));
  db.exec('DELETE FROM ingested_lines');
  db.close();
  await 확인(가, 해결(가.상태폴더), '구버전 DB');
  // ② 옛 적재기록.json: 파일 기록 없이 적재한 원장 + 날 → 해시 16자 기록만 있다.
  const 나 = 준비('old-record');
  const buf = fs.readFileSync(나.파일);
  await 적.적재(적.줄풀기(buf.toString('utf8')), { 상태폴더: 나.상태폴더, 날짜: '2026-11-01' });
  fs.writeFileSync(path.join(나.상태폴더, '적재기록.json'), JSON.stringify({ '2026-11-01': require('node:crypto').createHash('sha256').update(buf).digest('hex').slice(0, 16) }));
  await 확인(나, 해결(나.상태폴더), '옛 적재기록.json');
});

test('[Astra r3 P1-9] 매일동기화: 같은 원천id(p1)로 미확인 정책을 적재한 뒤 공식: true 줄을 덧붙여 재동기화하면 신호 1건 유지 · 당일 정책 경보 1건 · 긴급 브리핑 1건이다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 정책 = { 종류: '신호', 원천id: 'p1', 유형: '숏폼 정책', 플랫폼: '유튜브 쇼츠', 제목: '쇼츠 AI 라벨 의무화 정책', url: 'https://blog.youtube.example/label' };
  fs.writeFileSync(파일, JSON.stringify({ ...정책, 공식: false }) + '\n');
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 첫 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(첫.적재, 1, JSON.stringify(첫));
  assert.equal(첫.적재요약.정책경보, 0);
  assert.equal(읽기(상태폴더, 'policy_alerts.jsonl').length, 0);
  assert.equal(만.브리핑({ 상태폴더, 오늘: '2026-11-01' }).긴급예외, 0);
  fs.appendFileSync(파일, JSON.stringify({ ...정책, 공식: true }) + '\n');
  const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(둘.상태, '정상', JSON.stringify(둘));
  assert.equal(둘.적재, 1, `공식 확인 줄을 기적재로 셌다: ${JSON.stringify(둘)}`);
  assert.equal(둘.적재요약.정책경보, 1, JSON.stringify(둘));
  const v = 적.뷰짓기(상태폴더);
  assert.equal(v.신호.size, 1, '신호가 중복 등록됐다');
  const 경보 = 읽기(상태폴더, 'policy_alerts.jsonl');
  assert.equal(경보.length, 1);
  assert.equal(경보[0].날짜, '2026-11-01');
  const b = 만.브리핑({ 상태폴더, 오늘: '2026-11-01' });
  assert.equal(b.긴급예외, 1);
  assert.equal(b.항목.filter((x) => x.까닭 === '당일 숏폼 정책 변경').length, 1);
});

/* ── Astra r4 재검수 ──────────────────────────────────────── */

test('[Astra r4 P1-4] 구 원장에 남은 반증조건 「----」 rebuttal 1건만 있는 실험 가설은 제품 기획 승격 때 완료 반박 0건으로 거절된다(유효 반박이면 통과)', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const oid = 기회ids(r)[0];
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  // 구버전 원장: 지금 반박검증이면 거절될 반증조건 「----」 반박이 rebuttal 사건으로 그대로 남아 있다.
  const 구반박 = {
    rebuttal_id: 'rb_legacy0001', 유형: '더 싼 대안', 주장: '캡컷이면 된다',
    실증: [{ 유형: '대체재 비교', 근거종류: '대체재 가격·시간 비교', url: 'https://capcut.example.com/pricing', 비교요약: '캡컷 프로 가격 9900', 단위비용: { 가격: 9900, 소요시간분: null } }],
    반증조건: '----', 판정: '불성립', authorHash: 'ah_legacy', 기각권고: false,
  };
  적.원장트랜잭션(폴더, (tx) => tx.덧붙이기('opportunities', [{ ev: 'rebuttal', opportunity_id: oid, 반박: 구반박, 날짜: '2026-11-03', at: 'x' }]));
  const o = 적.뷰짓기(폴더).기회.get(oid);
  assert.equal(o.반박.length, 1, '구 반박이 복원되지 않았다');
  assert.equal(o.반박[0].반증조건, '----');
  assert.equal(만.저장반박유효(o.반박[0]), false);
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 오늘: '2026-11-06', 근거: 통과근거() }),
    (e) => e.code === 'GATE_REFUSED' && /반박 완료 기록이 없다/.test(e.message));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  // 헬퍼 경계: 반증조건은 유효해도 실증 url이 안전URL을 못 지나거나 「못 찾음」인데 찾아본범위가 없으면 무효다.
  const 좋은 = { ...구반박, 반증조건: '블라인드 승률 40% 미만이면 무너진다' };
  assert.equal(만.저장반박유효(좋은), true);
  assert.equal(만.저장반박유효({ ...좋은, 실증: [] }), false);
  assert.equal(만.저장반박유효({ ...좋은, 실증: [{ ...좋은.실증[0], url: 'https://9001011234567.example.com/p' }] }), false);
  assert.equal(만.저장반박유효({ ...좋은, 판정: '못 찾음' }), false);
  assert.equal(만.저장반박유효({ ...좋은, 판정: '못 찾음', 찾아본범위: '앱스토어 상위 50' }), true);
  assert.equal(만.저장반박유효({ ...좋은, 실증: [{ 유형: '원가 역산', 단위비용: { api: 'x', 단위: '1k', 단가: 2, 건당사용량: 3, 건당원가: 6 } }] }), true);
  assert.equal(만.저장반박유효({ ...좋은, 실증: [{ 유형: '원가 역산', 단위비용: { 단가: 2, 건당사용량: 3 } }] }), false);
  // 지금 기준의 유효 반박을 더하면 승격된다.
  만.반박({ 상태폴더: 폴더, 기회: oid, 입력: 유효반박(), 오늘: '2026-11-03' });
  assert.equal(만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 오늘: '2026-11-06', 근거: 통과근거() }).으로 ?? 적.뷰짓기(폴더).기회.get(oid).상태, '제품 기획');
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '제품 기획');
});

test('[Astra r4 P1-5] 한 JSONL 파일에 같은 신호의 11-13 생존 · 11-27 해지 관측을 함께 주면 점검(오늘 11-27)이 D10 생존 후보 · D30 서랍행을 둘 다 정확히 판정한다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  const 창 = 적.뷰짓기(상태폴더).신호.get(sid).관측창;
  assert.deepEqual([창.d10_due, 창.d30_due], ['2026-11-13', '2026-11-27']);
  const 파일 = path.join(뿌리폴더, '관측.jsonl');
  fs.writeFileSync(파일, [
    { signal_id: sid, 관측일: '2026-11-13', 독립2차글: 5, 실무정착: 1 },
    { signal_id: sid, 관측일: '2026-11-27', 부정: { 해지: true } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const 표 = 만.관측읽기(파일);
  assert.deepEqual(표.get(sid).map((x) => x.관측일), ['2026-11-13', '2026-11-27'], '앞줄 관측이 덮였다');
  const p = await 만.점검({ 상태폴더, 오늘: '2026-11-27', 실행: true, 관측: 파일 });
  assert.deepEqual(p.처리.map((x) => [x.회차, x.결과]).sort(), [['D10', '생존 후보'], ['D30', '서랍행']]);
  // 공용 관측합치기: 명시 회차 키도 날짜별로 쌓고, 같은 관측일이면 나중 줄로 바꾼다.
  const 합 = 만.관측합치기(new Map(), [
    { signal_id: 'sg_a', 회차: 'D10', 관측일: '2026-11-20', 독립2차글: 1 },
    { signal_id: 'sg_a', 회차: 'D10', 관측일: '2026-11-13', 독립2차글: 2 },
    { signal_id: 'sg_a', 회차: 'D10', 관측일: '2026-11-13', 독립2차글: 3 },
  ]);
  assert.deepEqual(합.get('sg_a#D10').map((x) => [x.관측일, x.독립2차글]), [['2026-11-13', 3], ['2026-11-20', 1]]);
});

test('[Astra r4 P1-6] 매일동기화: 10-28 공개 당일 발견 신호의 11-07(생존) · 11-27(해지) 관측 폴더를 11-27에 처음 동기화해도 D10 생존 후보 · D30 서랍행이 둘 다 확정된다(35일 창)', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-28', discovered_at: '2026-10-28' })], { 상태폴더, 날짜: '2026-10-28' });
  const [sid] = 등록id(r);
  const 창 = 적.뷰짓기(상태폴더).신호.get(sid).관측창;
  assert.deepEqual([창.d10_due, 창.d30_due], ['2026-11-07', '2026-11-27']);
  for (const [d, 관] of [['2026-11-07', { 독립2차글: 5, 실무정착: 1 }], ['2026-11-27', { 부정: { 해지: true } }]]) {
    fs.mkdirSync(path.join(원천, d), { recursive: true });
    fs.writeFileSync(path.join(원천, d, 'SHIFT_관측.jsonl'), JSON.stringify({ signal_id: sid, ...관 }) + '\n');
  }
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 결과 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-27T12:00:00+09:00'));
  assert.equal(결과.상태, '정상', JSON.stringify(결과));
  assert.equal(결과.점검, 2, JSON.stringify(결과));
  assert.equal(결과.관측대기, 0, JSON.stringify(결과));
  const 체크 = 읽기(상태폴더, 'signals.jsonl').filter((e) => e.ev === 'check' && e.signal_id === sid);
  assert.deepEqual(체크.map((e) => [e.회차, e.결과]).sort(), [['D10', '생존 후보'], ['D30', '서랍행']]);
});

test('[Astra r4 P1-7] 11-13 폴더에 관측일 11-25 해지 줄을 넣고 11-13에 동기화하면 미래 관측이라 D10을 확정하지 않고 관측대기에 둔다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  fs.mkdirSync(path.join(원천, '2026-11-13'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-11-13', 'SHIFT_관측.jsonl'), [
    { signal_id: sid, 관측일: '2026-11-25', 부정: { 해지: true } },
    { signal_id: sid, 회차: 'D10', 관측일: '2026-11-25', 부정: { 해지: true } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 결과 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-13T12:00:00+09:00'));
  assert.equal(결과.상태, '정상', JSON.stringify(결과));
  assert.equal(결과.점검, 0, `미래 관측으로 D10을 확정했다: ${JSON.stringify(결과)}`);
  assert.equal(결과.관측대기, 1, JSON.stringify(결과));
  assert.equal(적.뷰짓기(상태폴더).신호.get(sid).점검.D10, undefined);
  // 헬퍼도 오늘보다 뒤 관측일은 무시한다(명시 회차 · 회차 없는 줄 모두).
  const s = 적.뷰짓기(상태폴더).신호.get(sid);
  const 표 = new Map([
    [sid, [{ signal_id: sid, 관측일: '2026-11-25', 부정: { 해지: true } }]],
    [`${sid}#D10`, [{ signal_id: sid, 회차: 'D10', 관측일: '2026-11-25', 부정: { 해지: true } }]],
  ]);
  assert.equal(만.회차관측고르기(표, s, 'D10', '2026-11-13', '2026-11-13'), null);
  assert.ok(만.회차관측고르기(표, s, 'D10', '2026-11-13', '2026-11-25'));
});

test('[Astra r4 P1-8] 현행 DB: 같은 원천이 당일 열림 → 시장 해결됨 → 열림(새 가게 증거)을 순서대로 보내면 상태 이력 3건 · 최종 열림이다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 보냄 = async (줄) => {
    fs.appendFileSync(파일, JSON.stringify(줄) + '\n');
    const r = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
    assert.equal(r.상태, '정상', JSON.stringify(r));
    assert.equal(r.적재, 1, `새 줄 하나만 세야 한다: ${JSON.stringify(r)}`);
  };
  await 보냄({ ...증거줄('가게A'), 원천id: 'cafe-1', 상태: '열림' });
  const [bid] = [...적.뷰짓기(상태폴더).병목.keys()];
  await 보냄({ ...증거줄('가게A'), 원천id: 'cafe-1', 상태: '시장 해결됨' });
  assert.equal(적.뷰짓기(상태폴더).병목.get(bid).상태, '시장 해결됨');
  await 보냄({ ...증거줄('가게C'), 원천id: 'cafe-1', 상태: '열림' });
  const 이력 = 읽기(상태폴더, 'bottlenecks.jsonl').filter((e) => e.ev === 'status' && e.bottleneck_id === bid);
  assert.deepEqual(이력.map((e) => e.상태), ['열림', '시장 해결됨', '열림']);
  const v = 적.뷰짓기(상태폴더);
  assert.equal(v.병목.get(bid).상태, '열림');
  assert.ok(v.병목.get(bid).증거.some((e) => e.조직해시 || e.event_key), '새 가게 증거가 들어야 한다');
  assert.equal(v.병목.get(bid).증거.length, 2);
});

test('[Astra r4 P1-9] 매일동기화: 11-01 파일의 미확인 p1(11-01 브리핑 0건) → 11-02에 같은 11-01 파일에 공식: true를 덧붙여 동기화하면 11-02 브리핑에 당일 정책 경보 1건이 든다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 정책 = { 종류: '신호', 원천id: 'p1', 유형: '숏폼 정책', 플랫폼: '유튜브 쇼츠', 제목: '쇼츠 AI 라벨 의무화 정책', url: 'https://blog.youtube.example/label' };
  fs.writeFileSync(파일, JSON.stringify({ ...정책, 공식: false }) + '\n');
  const 첫 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-01T12:00:00+09:00'));
  assert.equal(첫.적재요약.정책경보, 0, JSON.stringify(첫));
  assert.equal(만.브리핑({ 상태폴더, 오늘: '2026-11-01' }).긴급예외, 0);
  fs.appendFileSync(파일, JSON.stringify({ ...정책, 공식: true }) + '\n');
  const 둘 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-02T12:00:00+09:00'));
  assert.equal(둘.상태, '정상', JSON.stringify(둘));
  assert.ok(둘.적재파일.includes('2026-11-01'), JSON.stringify(둘));
  assert.equal(둘.적재요약.정책경보, 1, JSON.stringify(둘));
  const 경보 = 읽기(상태폴더, 'policy_alerts.jsonl');
  assert.equal(경보.length, 1);
  assert.equal(경보[0].날짜, '2026-11-02', '경보 날짜는 실제 처리일이어야 한다');
  const b = 만.브리핑({ 상태폴더, 오늘: '2026-11-02' });
  assert.equal(b.긴급예외, 1);
  assert.equal(b.항목.filter((x) => x.까닭 === '당일 숏폼 정책 변경').length, 1);
  assert.equal(만.브리핑({ 상태폴더, 오늘: '2026-11-01' }).긴급예외, 0);
  // 직접 적재: 경보날짜를 주지 않으면 원천 날짜가 경보 날짜다.
  const 다른폴더 = path.join(뿌리폴더, 'direct');
  const r = await 적.적재([{ ...정책, 원천id: 'p2', 공식: true }], { 상태폴더: 다른폴더, 날짜: '2026-11-01' });
  assert.equal(r.사건.policy[0].날짜, '2026-11-01');
});

test('[Astra r5 P1-1] 구 JSONL에서 날짜 없는 「실패 원문」 반박 1건만 복원한 실험은 제품 기획 승격 때 거절되고, 날짜가 있는 정상 실패 원문이면 통과한다', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const oid = 기회ids(r)[0];
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  const 실패원문 = { 유형: '실패 원문', 근거종류: '실사용자 실패 원문', url: 'https://forum.example.com/t/123', 비교요약: '실사용자 실패 원문' };
  const 구반박 = {
    rebuttal_id: 'rb_legacy_nodate', 유형: '유지 실패', 주장: '한 달 뒤 다들 그만둔다',
    실증: [실패원문], 반증조건: '30일 잔존율이 40% 이상이면 무너진다', 판정: '불성립', authorHash: 'ah_legacy', 기각권고: false,
  };
  적.원장트랜잭션(폴더, (tx) => tx.덧붙이기('opportunities', [{ ev: 'rebuttal', opportunity_id: oid, 반박: 구반박, 날짜: '2026-11-03', at: 'x' }]));
  const o = 적.뷰짓기(폴더).기회.get(oid);
  assert.equal(o.반박.length, 1, '구 반박이 복원되지 않았다');
  assert.equal(만.저장반박유효(o.반박[0]), false, '날짜 없는 실패 원문을 통과시켰다');
  assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 오늘: '2026-11-06', 근거: 통과근거() }),
    (e) => e.code === 'GATE_REFUSED' && /반박 완료 기록이 없다/.test(e.message));
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  // 헬퍼 경계: 신규 실증검사와 같은 기준.
  assert.equal(만.저장반박유효({ ...구반박, 실증: [{ ...실패원문, 날짜: '2026-10-30' }] }), true);
  assert.equal(만.저장반박유효({ ...구반박, 실증: [{ 유형: '대체재 비교', url: 'https://capcut.example.com/pricing' }] }), false, '가격 · 시간 숫자 없는 대체재 비교');
  assert.equal(만.저장반박유효({ ...구반박, 실증: [{ 유형: '대체재 비교', url: 'https://capcut.example.com/pricing', 비교요약: '캡컷 45분', 단위비용: { 가격: null, 소요시간분: 45 } }] }), true);
  assert.equal(만.저장반박유효({ ...구반박, 실증: [{ 유형: '원가 역산', 단위비용: { api: 'x', 단위: '1k', 단가: 2, 건당사용량: 3, 건당원가: 7 } }] }), false, '곱셈이 맞지 않는 원가 역산');
  assert.equal(만.저장반박유효({ ...구반박, 실증: [{ 유형: '원가 역산', 단위비용: { api: 'x', 단위: '1k', 단가: 2, 건당사용량: 3, 건당원가: 6 } }] }), true);
  // 날짜가 있는 정상 실패 원문 반박을 원장에 더하면 승격된다.
  적.원장트랜잭션(폴더, (tx) => tx.덧붙이기('opportunities', [{ ev: 'rebuttal', opportunity_id: oid, 반박: { ...구반박, rebuttal_id: 'rb_legacy_dated', 실증: [{ ...실패원문, 날짜: '2026-10-30' }] }, 날짜: '2026-11-03', at: 'x' }]));
  만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 오늘: '2026-11-06', 근거: 통과근거() });
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '제품 기획');
});

test('[Astra r6 P1-1 · P1-2] 구 JSONL에서 판정 누락 · 모르는 유형 반박, 음수 원가 역산 반박 1건만 복원한 실험은 제품 기획 승격 때 GATE_REFUSED', async (t) => {
  const 원가 = { 유형: '원가 역산', 근거종류: 'API 단위 원가 역산', 비교요약: 'x 2×3=6 (1k)', 단위비용: { api: 'x', 단위: '1k', 단가: 2, 건당사용량: 3, 건당원가: 6 } };
  const 기본 = { 유형: '더 싼 대안', 주장: '더 싼 API가 있다', 실증: [원가], 반증조건: '건당 원가가 10원을 넘으면 무너진다', 판정: '불성립', authorHash: 'ah_legacy', 기각권고: false };
  assert.equal(만.저장반박유효(기본), true, '정상 반박 기준선');
  const { 판정: _없앰, ...판정없음 } = 기본;
  const 경우들 = [
    ['판정 누락', { ...판정없음, rebuttal_id: 'rb_legacy_noverdict' }],
    ['모르는 유형', { ...기본, rebuttal_id: 'rb_legacy_badtype', 유형: '그냥 별로' }],
    ['음수 원가 역산', { ...기본, rebuttal_id: 'rb_legacy_negative', 실증: [{ ...원가, 단위비용: { ...원가.단위비용, 단가: 2, 건당사용량: -3, 건당원가: -6 } }] }],
  ];
  for (const [이름, 구반박] of 경우들) {
    const 폴더 = 임시(t);
    const r = await 급행준비(폴더);
    const oid = 기회ids(r)[0];
    assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
    적.원장트랜잭션(폴더, (tx) => tx.덧붙이기('opportunities', [{ ev: 'rebuttal', opportunity_id: oid, 반박: 구반박, 날짜: '2026-11-03', at: 'x' }]));
    const o = 적.뷰짓기(폴더).기회.get(oid);
    assert.equal(o.반박.length, 1, `${이름}: 구 반박이 복원되지 않았다`);
    assert.equal(만.저장반박유효(o.반박[0]), false, `${이름}: 무효 반박을 통과시켰다`);
    assert.throws(() => 만.전이({ 상태폴더: 폴더, 기회: oid, 상태: '제품 기획', 오늘: '2026-11-06', 근거: 통과근거() }),
      (e) => e.code === 'GATE_REFUSED' && /반박 완료 기록이 없다/.test(e.message), 이름);
    assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험', 이름);
  }
  // 헬퍼 경계: 신규 반박검증 · 실증검사와 같은 기준.
  assert.equal(만.저장반박유효({ ...기본, 판정: '모름' }), false);
  assert.equal(만.저장반박유효({ ...기본, 실증: [{ ...원가, 단위비용: { ...원가.단위비용, api: '' } }] }), false, 'API 없는 원가 역산');
  assert.equal(만.저장반박유효({ ...기본, 실증: [{ ...원가, 단위비용: { ...원가.단위비용, 단가: -2, 건당사용량: -3, 건당원가: 6 } }] }), false, '음수 곱 원가 역산');
  assert.equal(만.저장반박유효({ ...기본, 실증: [{ 유형: '대체재 비교', url: 'https://capcut.example.com/pricing', 단위비용: { 가격: 9900 } }] }), false, '비교요약 없는 대체재 비교');
  const 직접 = 만.반박검증({ 유형: '더 싼 대안', 실증: [{ 종류: '원가 역산', api: 'x', 단위: '1k', 단가: 2, 건당사용량: 3, 건당원가: 6 }], 반증조건: '건당 원가가 10원을 넘으면 무너진다', 판정: '불성립' });
  assert.equal(직접.유효, true);
  assert.equal(만.저장반박유효(직접.반박), true, '반박검증을 지난 반박은 저장 뒤에도 유효해야 한다');
});

test('[Astra r7 P1-1] 단위 「$」(0.029 × 100 = 2.9) 원가 역산 반박을 저장한 뒤 제품 기획 승격이 종료 0으로 지나간다(저장반박유효 = 반박검증 동치)', async (t) => {
  const 폴더 = 임시(t);
  const r = await 급행준비(폴더);
  const oid = 기회ids(r)[0];
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '저비용 비교 실험');
  const 입력 = { 유형: '더 싼 대안', 주장: '더 싼 API가 있다', 실증: [{ 종류: '원가 역산', api: 'gpt-mini', 단위: '$', 단가: 0.029, 건당사용량: 100, 건당원가: 2.9 }],
    반증조건: '건당 원가가 3달러를 넘으면 무너진다', 판정: '불성립', 작성자: '반박AI-1' };
  const 직접 = 만.반박검증(입력);
  assert.equal(직접.유효, true, JSON.stringify(직접));
  assert.equal(직접.반박.실증[0].단위비용.단위, '$');
  assert.equal(만.저장반박유효(직접.반박), true, '반박검증을 지난 「$」 단위 반박이 저장 뒤 무효가 됐다');
  for (const 단위 of ['₩', '$', '1k tokens']) {
    assert.equal(만.저장반박유효({ ...직접.반박, 실증: [{ ...직접.반박.실증[0], 단위비용: { ...직접.반박.실증[0].단위비용, 단위 } }] }), true, 단위);
  }
  // 대체재 비교요약 · 「못 찾음」 찾아본범위도 기호만 든 글이 반박검증과 같은 기준으로 지나간다(빈 글 · 가림표만은 무효).
  const 대체 = { 유형: '대체재 비교', 근거종류: '대체재 가격·시간 비교', url: 'https://capcut.example.com/pricing', 비교요약: '$', 단위비용: { 가격: 9900 } };
  assert.equal(만.저장반박유효({ ...직접.반박, 실증: [대체] }), true, '기호 비교요약');
  assert.equal(만.저장반박유효({ ...직접.반박, 실증: [{ ...대체, 비교요약: ' [가림] ' }] }), false, '가림표만 든 비교요약');
  assert.equal(만.저장반박유효({ ...직접.반박, 판정: '못 찾음', 찾아본범위: '$' }), true, '기호 찾아본범위');
  assert.equal(만.저장반박유효({ ...직접.반박, 판정: '못 찾음', 찾아본범위: '  ' }), false, '빈 찾아본범위');
  const 돌려 = (...a) => spawnSync(process.execPath, [만기도구, ...a, '--상태폴더', 폴더], { encoding: 'utf8' });
  const 반 = 돌려('반박', '--기회', oid, '--입력', JSON.stringify(입력), '--오늘', '2026-11-03');
  assert.equal(반.status, 0, `${반.stdout}${반.stderr}`);
  const o = 적.뷰짓기(폴더).기회.get(oid);
  assert.equal(o.반박.length, 1);
  assert.equal(o.반박[0].실증[0].단위비용.단위, '$');
  const 승 = 돌려('전이', '--기회', oid, '--상태', '제품 기획', '--근거', JSON.stringify(통과근거()), '--오늘', '2026-11-06');
  assert.equal(승.status, 0, `${승.stdout}${승.stderr}`);
  assert.equal(적.뷰짓기(폴더).기회.get(oid).상태, '제품 기획');
});

test('[Astra r5 P1-2] 11-13 생존 줄(회차 없음) + 회차 D10 · 관측일 11-25 해지 줄이 함께 있으면 11-13 동기화는 미래 줄을 버리고 당일 생존 줄로 D10 생존 후보를 확정한다', async (t) => {
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const r = await 적.적재([신제품줄(1, { first_published_at: '2026-10-10', discovered_at: '2026-11-06' })], { 상태폴더, 날짜: '2026-11-06' });
  const [sid] = 등록id(r);
  fs.mkdirSync(path.join(원천, '2026-11-13'), { recursive: true });
  fs.writeFileSync(path.join(원천, '2026-11-13', 'SHIFT_관측.jsonl'), [
    { signal_id: sid, 관측일: '2026-11-13', 독립2차글: 5, 실무정착: 1 },
    { signal_id: sid, 회차: 'D10', 관측일: '2026-11-25', 부정: { 해지: true } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const 결과 = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, Date.parse('2026-11-13T12:00:00+09:00'));
  assert.equal(결과.상태, '정상', JSON.stringify(결과));
  assert.equal(결과.점검, 1, JSON.stringify(결과));
  assert.equal(결과.관측대기, 0, JSON.stringify(결과));
  const 체크 = 읽기(상태폴더, 'signals.jsonl').filter((e) => e.ev === 'check' && e.signal_id === sid);
  assert.deepEqual(체크.map((e) => [e.회차, e.결과]), [['D10', '생존 후보']]);
  // 헬퍼: 명시 회차 줄이 모두 미래면 회차 없는 당일 관측으로 폴백한다.
  const s = 적.뷰짓기(상태폴더).신호.get(sid);
  const 생존 = { signal_id: sid, 관측일: '2026-11-13', 독립2차글: 5, 실무정착: 1 };
  const 표 = new Map([[sid, [생존]], [`${sid}#D10`, [{ signal_id: sid, 회차: 'D10', 관측일: '2026-11-25', 부정: { 해지: true } }]]]);
  assert.equal(만.회차관측고르기(표, s, 'D10', '2026-11-13', '2026-11-13'), 생존);
});

test('[Astra r5 P1-3] 구버전 DB(ingested_lines 0건)에 열림 → 시장 해결됨이 기록된 뒤, 당일 파일에 같은 원천의 새 가게 증거 + 열림을 덧붙여 재동기화하면 새 증거 1건 · 상태 이력 3건 · 최종 열림이다', async (t) => {
  const { SHIFT단계 } = require('../tools/오리진매일동기화.js');
  const { DatabaseSync } = require('node:sqlite');
  const 뿌리폴더 = 임시(t);
  const 상태폴더 = path.join(뿌리폴더, 'shift_state'), 원천 = path.join(뿌리폴더, '원천');
  const 파일 = path.join(원천, '2026-11-01', 'SHIFT_줄.jsonl');
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 때 = Date.parse('2026-11-01T12:00:00+09:00');
  const 보냄 = async (줄) => {
    fs.appendFileSync(파일, JSON.stringify(줄) + '\n');
    const r = await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
    assert.equal(r.상태, '정상', JSON.stringify(r));
    return r;
  };
  await 보냄({ ...증거줄('가게A'), 원천id: 'cafe-1', 상태: '열림' });
  const [bid] = [...적.뷰짓기(상태폴더).병목.keys()];
  await 보냄({ ...증거줄('가게A'), 원천id: 'cafe-1', 상태: '시장 해결됨' });
  assert.equal(적.뷰짓기(상태폴더).병목.get(bid).상태, '시장 해결됨');
  const 앞증거 = 적.뷰짓기(상태폴더).병목.get(bid).증거.length;
  // 구버전 DB로 만든다: ingested_files만 남고 ingested_lines는 비어 있다.
  const db = new DatabaseSync(path.join(상태폴더, 'shift_state.sqlite'));
  db.exec('DELETE FROM ingested_lines');
  db.close();
  await 보냄({ ...증거줄('가게C'), 원천id: 'cafe-1', 상태: '열림' });
  const 이력 = 읽기(상태폴더, 'bottlenecks.jsonl').filter((e) => e.ev === 'status' && e.bottleneck_id === bid);
  assert.deepEqual(이력.map((e) => e.상태), ['열림', '시장 해결됨', '열림']);
  const v = 적.뷰짓기(상태폴더);
  assert.equal(v.병목.get(bid).상태, '열림');
  assert.equal(v.병목.get(bid).증거.length, 앞증거 + 1, '새 가게 증거 1건만 더해야 한다');
  // 다시 돌려도(이제 ingested_lines가 채워졌다) 아무것도 늘지 않는다.
  await SHIFT단계({ SHIFT상태: 상태폴더, SHIFT원천: 원천 }, 때);
  assert.equal(읽기(상태폴더, 'bottlenecks.jsonl').filter((e) => e.ev === 'status' && e.bottleneck_id === bid).length, 3);
});
