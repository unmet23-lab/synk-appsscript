'use strict';
// 공모 응모 자격 거르기 시험(2026-11-20, 유호님 「그런것들은 아예 리스트업에서 뺴줘」).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 자격 = require('../tools/lib/contest-eligibility.cjs');
const 지도 = require('../tools/공모지도.js');

// 시험용 가상의 신청자다(실제 신청자 조건은 비공개 보관함에만 있다).
const 조건 = { schema: 'synk-applicant-v1', 만나이: 40, 사는곳: ['강원', '강원특별자치도', '춘천', '춘천시'], 학생: false, 직장인: false, 사업자: false, 법인: false, 가지않는곳: ['대전'] };
const 빈제한 = { 누구나: false, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 최소나이: null, 최대나이: null, 현장지역: [] };

test('다른 시 거주자만 내는 공모는 안 됨, 사는 도 · 시와 전국은 됨', () => {
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['제천시'], 최소나이: 14 }, 조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['강원특별자치도'] }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['춘천시'] }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['전국'] }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 누구나: true }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['한국', '일본', '미국'] }, 조건).status, '됨', '나라 이름 한국은 전국이다');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['South Korea'] }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 지역: ['일본', '대만'] }, 조건).status, '안 됨');
});

test('쌓인 카본 판정은 지금 규칙으로 다시 맞대고, 사람이 넣은 판정은 건드리지 않는다', () => {
  const 판정 = { items: {
    a: { title: 'a', status: '안 됨', reason: '옛 규칙', by: '카본', 제한: { ...빈제한, 지역: ['한국', '일본'] } },
    b: { title: 'b', status: '안 됨', reason: '사람이 확인', by: '수동' },
    c: { title: 'c', status: '확인 필요', reason: '못 읽음', by: '카본' },
  } };
  assert.strictEqual(자격.다시판정(판정, 조건), 1);
  assert.strictEqual(판정.items.a.status, '됨');
  assert.strictEqual(판정.items.b.status, '안 됨');
  assert.strictEqual(판정.items.c.status, '확인 필요');
});

test('학생만 · 단체만 · 나이 · 대전 현장은 안 됨', () => {
  assert.strictEqual(자격.판정하기({ ...빈제한, 학생만: true, 최소나이: 19 }, 조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 단체만: true }, 조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 최대나이: 39 }, 조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 최소나이: 19, 최대나이: 49 }, 조건).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 현장지역: ['대전 유성구'] }, 조건).status, '안 됨');
});

test('카본 인용이 원문에 없으면 버린다', () => {
  const 원문 = '응모자격: 만 14세 이상 제천시민(제천 소재 학생 및 직장인 포함)';
  assert.ok(자격.답읽기({ quote: '만 14세 이상 제천시민', 누구나: false, 지역: ['제천'], 최소나이: 14, 최대나이: -1 }, 원문));
  assert.strictEqual(자격.답읽기({ quote: '전국 누구나', 누구나: true }, 원문), null);
  assert.strictEqual(자격.답읽기({ quote: '만 14세 이상 제천시민', 최대나이: -1 }, 원문).제한.최대나이, null);
});

test('운영 조건은 원문에 있는 인용만 받고, 엉뚱한 숫자는 버린다', () => {
  const 원문 = '응모자격: 누구나 접수기간: 2026. 11. 3.(월) ~ 11. 30.(일) 18:00까지 시상식: 12. 4.(금) 수상자 참석 필수 1인 2작품 이내 총상금 1,000만원';
  const 답 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 지역: [], 최소나이: -1, 최대나이: -1,
    마감: '2026-11-30 18:00', 마감quote: '11. 30.(일) 18:00까지', 현장참석: true, 현장quote: '시상식: 12. 4.(금) 수상자 참석 필수',
    확인전화: false, 서명날인: false, 작품수상한: 2, 상금합계만원: 1000, 주최종류: '공공' }, 원문);
  assert.deepStrictEqual(답.공고, { 마감: '2026-11-30 18:00', 마감quote: '11. 30.(일) 18:00까지', 현장참석: true, 현장quote: '시상식: 12. 4.(금) 수상자 참석 필수',
    확인전화: false, 서명날인: false, 작품수상한: 2, 상금합계만원: 1000, 주최종류: '공공' });
  const 틀린 = 자격.답읽기({ quote: '응모자격: 누구나', 마감: '2026-12-01', 마감quote: '12월 1일까지', 현장참석: true, 현장quote: '본선 참석', 작품수상한: -1, 상금합계만원: -1, 주최종류: '정부' }, 원문);
  assert.deepStrictEqual(틀린.공고, { 마감: '', 현장참석: false, 확인전화: false, 서명날인: false, 작품수상한: null, 상금합계만원: null, 주최종류: '모름' });
  assert.match(자격.공고문장(원문), /시상식: 12\. 4\./);
});

test('자격 문장만 뽑는다', () => {
  const t = '공모명: 응답하라 제천 공모기간: 9월 28일 ~ 11월 20일 응모자격: 만 14세 이상 제천시민 공모분야: AI영상';
  assert.match(자격.자격문장(t), /응모자격: 만 14세 이상 제천시민/);
  assert.strictEqual(자격.자격문장('공모명과 상금만 있는 글'), '');
});

function 폴더() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-elig-'));
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify(조건));
  return dir;
}

test('자격확인은 원문을 읽고 카본 판정을 쌓는다(개인 조건은 카본에 보내지 않는다)', async () => {
  const dir = 폴더();
  const 보낸글 = [];
  const fetchPage = async url => ({ 됨: true, 글: url.includes('jecheon') ? '<p>응모자격: 만 14세 이상 제천시민(제천 소재 학생 및 직장인 포함)</p>' : '<p>상금 안내</p>' });
  const carbon = async ({ prompt }) => {
    보낸글.push(prompt);
    const id = 자격.열쇠('응답하라 제천 AI영상 공모전');
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id, quote: '만 14세 이상 제천시민(제천 소재 학생 및 직장인 포함)', 누구나: false, 지역: ['제천'], 학생만: false, 직장인만: false, 단체만: false, 최소나이: 14, 최대나이: -1, 현장지역: [] }] }) };
  };
  const r = await 자격.자격확인(dir, [
    { 제목: '응답하라 제천 AI영상 공모전', 주소: 'https://jecheon.example.kr/notice (접수 메일)' },
    { 제목: '그림만 있는 공모', 주소: 'https://image-only.example.kr/n' },
    { 제목: '주소 없는 공모', 주소: '' },
  ], { fetchPage, carbon, budgetMs: 600000 });
  assert.strictEqual(r.checked, 3);
  const 판정 = 자격.판정읽기(dir);
  assert.strictEqual(자격.판정찾기(판정, '응답하라 제천 AI영상 공모전').status, '안 됨');
  assert.strictEqual(자격.판정찾기(판정, '그림만 있는 공모').status, '확인 필요');
  assert.strictEqual(자격.판정찾기(판정, '주소 없는 공모').status, '확인 필요');
  assert.ok(보낸글.length === 1 && !/춘천|강원|40/.test(보낸글[0]), '카본에는 공고 글만 간다');
  // 이미 판정한 공고는 다시 묻지 않는다.
  const r2 = await 자격.자격확인(dir, [{ 제목: '응답하라 제천 AI영상 공모전', 주소: 'https://jecheon.example.kr/notice' }], { fetchPage, carbon, budgetMs: 600000 });
  assert.strictEqual(r2.checked, 0);
  // 운영 조건이 없는 「확인 필요」는 7일 주기를 지키고, 마감이 7일 안쪽이면 하루마다 다시 본다.
  const 사흘뒤 = new Date(Date.now() + 3 * 864e5);
  const 마감 = 사흘뒤.toISOString().slice(0, 10);
  const r3 = await 자격.자격확인(dir, [{ 제목: '주소 없는 공모', 주소: '', 마감 }], { fetchPage, carbon, budgetMs: 600000 });
  assert.strictEqual(r3.checked, 0);
  const r4 = await 자격.자격확인(dir, [{ 제목: '주소 없는 공모', 주소: '', 마감 }], { fetchPage, carbon, budgetMs: 600000, 지금: new Date(Date.now() + 864e5) });
  assert.strictEqual(r4.checked, 1);
});

test('글에 자격 문장이 없으면 첨부에서 읽어 판정하고 출처를 남긴다', async () => {
  const dir = 폴더();
  const fetchPage = async () => ({ 됨: true, 글: '<p>포스터를 보세요</p><a href="/bbs/download.php?no=0">붙임1. 모집 공고.pdf</a>' });
  const 첨부읽기 = async (page, u, { 고르기 }) => {
    const 글 = '공모개요 응모자격: 만 14세 이상 제천시민(제천 소재 학생 및 직장인 포함) 공모분야';
    assert.ok(고르기(글));
    return { 글, 출처: { 종류: '첨부', 이름: '붙임1. 모집 공고.pdf' }, 본: [{ 이름: '붙임1. 모집 공고.pdf' }] };
  };
  const carbon = async () => ({ selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id: 자격.열쇠('응답하라 제천 AI영상 공모전'), quote: '만 14세 이상 제천시민', 누구나: false, 지역: ['제천'], 학생만: false, 직장인만: false, 단체만: false, 최소나이: 14, 최대나이: -1, 현장지역: [] }] }) });
  await 자격.자격확인(dir, [{ 제목: '응답하라 제천 AI영상 공모전', 주소: 'https://jecheon.example.kr/n' }], { fetchPage, carbon, 첨부읽기, budgetMs: 600000 });
  const v = 자격.판정찾기(자격.판정읽기(dir), '응답하라 제천 AI영상 공모전');
  assert.strictEqual(v.status, '안 됨');
  assert.strictEqual(v.출처, '첨부(붙임1. 모집 공고.pdf)');
});

test('다시 보다가 카본이 실패하면 앞서 정한 「됨」을 지우지 않는다', async () => {
  const dir = 폴더();
  const 제목 = '전국 누구나 AI 영상 공모전';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    [자격.열쇠(제목)]: { title: 제목, status: '됨', reason: '누구나 응모할 수 있다', by: '카본', checkedAt: '2026-11-01T00:00:00.000Z' },
  } }));
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  const carbon = async () => { throw Error('구독 통로 실패 — agy가 빈 답을 냈다'); };
  await 자격.자격확인(dir, [{ 제목, 주소: 'https://example.kr/n' }], { fetchPage, carbon, budgetMs: 600000, 지금: new Date('2026-11-20T00:00:00Z') });
  const v = 자격.판정찾기(자격.판정읽기(dir), 제목);
  assert.strictEqual(v.status, '됨');
  assert.match(v.retryReason, /빈 답/);
  assert.strictEqual(v.checkedAt, '2026-11-01T00:00:00.000Z', '다음 회차에 다시 보도록 확인 시각을 그대로 둔다');
});

test('읽기와 묻기를 번갈아 하고, 처음 보는 공고를 옛 판정 채우기보다 먼저 본다', async () => {
  const dir = 폴더();
  const 옛 = '운영 조건 없는 옛 공모';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    [자격.열쇠(옛)]: { title: 옛, status: '됨', reason: '누구나', by: '카본', checkedAt: new Date().toISOString() },
  } }));
  const 차례 = [];
  const fetchPage = async (u) => { 차례.push('읽기 ' + u.split('/').pop()); return { 됨: true, 글: '<p>응모자격: 전국 누구나</p>' }; };
  const carbon = async ({ prompt }) => {
    const ids = [...prompt.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
    차례.push('묻기 ' + ids.length);
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: ids.map(id => ({ id, quote: '응모자격: 전국 누구나', 누구나: true, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 최소나이: -1, 최대나이: -1, 현장지역: [] })) }) };
  };
  const 후보 = [{ 제목: 옛, 주소: 'https://ex.kr/old' }, ...['a', 'b', 'c'].map(x => ({ 제목: `새 공모 ${x}`, 주소: `https://ex.kr/${x}` }))];
  // 한 건씩 읽고 두 건씩 묻는 옛 차례(batchSize 2 · concurrency 1)는 그대로 고를 수 있다.
  const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, budgetMs: 600000, batchSize: 2, concurrency: 1 });
  assert.deepStrictEqual(차례, ['읽기 a', '읽기 b', '묻기 2', '읽기 c', '읽기 old', '묻기 2'], '두 건이 차면 다음 공고를 읽기 전에 묻는다');
  assert.deepStrictEqual([r.due, r.checked, r.asked], [4, 4, 2]);
});

test('앞서 「됨」인 공고는 이번에 못 읽어도 「확인 필요」로 내리지 않는다', async () => {
  const dir = 폴더();
  const 제목 = '전국 누구나 AI 영상 공모전';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    [자격.열쇠(제목)]: { title: 제목, status: '됨', reason: '누구나', by: '카본', checkedAt: '2026-11-01T00:00:00.000Z' },
  } }));
  await 자격.자격확인(dir, [{ 제목, 주소: 'https://example.kr/n' }], { fetchPage: async () => ({ 됨: false, 까닭: '연결하지 못했다' }), carbon: async () => assert.fail('묻지 않는다'), budgetMs: 600000, 지금: new Date('2026-11-20T00:00:00Z') });
  const v = 자격.판정찾기(자격.판정읽기(dir), 제목);
  assert.strictEqual(v.status, '됨');
  assert.strictEqual(v.retryReason, '공고를 읽지 못했다');
});

test('수동 제외는 제목 조각으로 맞고, 지도의 열린 공모에서 빠진다', () => {
  const dir = 폴더();
  자격.수동제외(dir, '응답하라, 제천', '만 14세 이상 제천시민만 응모(공고 원문)');
  const 판정 = 자격.판정읽기(dir);
  const 통합 = { items: [
    { id: 'a', title: '2026 시민 AI영상 공모전 <응답하라, 제천>', ai_video: { value: 'AI 영상' }, calendar_20261110: { end: '2026-11-20' } },
    { id: 'b', title: '부산 동구 AI 숏폼 영상 공모전', ai_video: { value: 'AI 영상' }, calendar_20261110: { end: '2026-11-22' } },
  ] };
  const 열린 = 지도.열린영상(통합, { items: [] }, '2026-11-20', new Date('2026-11-20T03:00:00Z'), 판정);
  assert.deepStrictEqual(열린.map(o => o.id), ['b']);
  assert.strictEqual(열린[0].자격, '확인 전');
  assert.throws(() => 자격.수동제외(dir, '제천', '짧음'), /네 글자/);
  // 자동화 서버는 PC에서 뺀 것을 따로 받아 제 판정 위에 얹어 읽는다
  const 서버 = 폴더(), 제목 = '응답하라, 제천';
  fs.writeFileSync(path.join(서버, '자격판정.json'), JSON.stringify({ ...판정, items: { [자격.열쇠(제목)]: { title: 제목, status: '됨', by: '카본' } } }));
  assert.strictEqual(자격.판정찾기(자격.판정읽기(서버), 제목).status, '됨');
  fs.writeFileSync(path.join(서버, '자격판정_수동.json'), JSON.stringify(판정));
  assert.deepStrictEqual(지도.열린영상(통합, { items: [] }, '2026-11-20', new Date('2026-11-20T03:00:00Z'), 자격.판정읽기(서버)).map(o => o.id), ['b']);
});

test('PC에서 거둔 수동 판정은 서버의 자격 확인이 그사이 돌았어도 서버에 남지 않고, 가려져 있던 자동 판정이 돌아온다', async () => {
  const 서버 = 폴더(), 제목 = '전국 누구나 AI 영상 공모전', 둘째 = '자동 판정이 없던 공모전';
  const 뺌 = (title) => ({ title, status: '안 됨', reason: '잘못 봄', by: '수동', checkedAt: '2026-11-20T00:00:00.000Z' });
  const 둠 = (이름, items) => fs.writeFileSync(path.join(서버, 이름), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items }));
  // 설치할 때 함께 넣어 판정파일에 남은 옛 수동 줄도 있다
  둠('자격판정.json', { [자격.열쇠(제목)]: { title: 제목, status: '됨', by: '카본' }, 옛수동줄: 뺌('옛 수동 줄') });
  둠('자격판정_수동.json', { [자격.열쇠(제목)]: 뺌(제목), [자격.열쇠(둘째)]: 뺌(둘째) });
  const 본 = (t) => 자격.판정찾기(자격.판정읽기(서버), t)?.status ?? null;
  assert.deepStrictEqual([제목, 둘째, '옛 수동 줄'].map(본), ['안 됨', '안 됨', null]);
  await 자격.자격확인(서버, [{ 제목: '새로 찾은 다른 공모전', 주소: 'https://example.kr/n' }], { budgetMs: 600000, spoolDir: path.join(서버, 'spool'),
    fetchPage: async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' }),
    carbon: async ({ prompt }) => ({ selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [...prompt.matchAll(/"id":"([^"]+)"/g)].map((m) => ({ id: m[1], quote: '응모자격: 전국 누구나', 누구나: true, 지역: [] })) }) }) });
  const 남은 = JSON.parse(fs.readFileSync(path.join(서버, '자격판정.json'), 'utf8')).items;
  assert.ok(남은[자격.열쇠('새로 찾은 다른 공모전')], '새 판정은 적힌다');
  assert.deepStrictEqual(Object.values(남은).filter((v) => v.by === '수동'), [], '얹은 줄은 판정파일에 적지 않는다');
  둠('자격판정_수동.json', {});
  assert.deepStrictEqual([제목, 둘째].map(본), ['됨', null]);
});

test('다른 자격 확인이 돌고 있으면 건너뛰고, 한 시간 넘은 잠금은 덮는다', async () => {
  const dir = 폴더();
  const 잠금 = path.join(dir, '자격판정.lock');
  fs.writeFileSync(잠금, JSON.stringify({ pid: 1, at: new Date().toISOString() }));
  const r = await 자격.자격확인(dir, [{ 제목: '어느 공모', 주소: '' }], { budgetMs: 600000 });
  assert.match(r.skipped, /돌고 있습니다/);
  fs.writeFileSync(잠금, JSON.stringify({ pid: 1, at: new Date(Date.now() - 61 * 6e4).toISOString() }));
  const r2 = await 자격.자격확인(dir, [{ 제목: '어느 공모', 주소: '' }], { fetchPage: async () => ({}), carbon: async () => ({}), budgetMs: 600000 });
  assert.strictEqual(r2.checked, 1);
  assert.ok(!fs.existsSync(잠금), '끝나면 잠금을 지운다');
});

test('특정 기관 수강생 · 회원만 낼 수 있으면 신청자 소속에 없을 때 안 된다(11-23 솔데스크)', () => {
  const 조건 = { 만나이: 30, 사는곳: ['서울'], 학생: false, 직장인: false, 사업자: true, 법인: false, 가지않는곳: [] };
  const 제한 = { 누구나: false, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 소속만: '솔데스크 수강생', 최소나이: null, 최대나이: null, 현장지역: [] };
  assert.deepStrictEqual(자격.판정하기(제한, 조건), { status: '안 됨', reason: '솔데스크 수강생만 응모할 수 있다' });
  assert.strictEqual(자격.판정하기(제한, { ...조건, 소속: ['솔데스크'] }).status, '됨');
  assert.strictEqual(자격.판정하기({ ...제한, 누구나: true }, 조건).status, '됨', '누구나 낼 수 있으면 소속을 보지 않는다');
  assert.strictEqual(자격.판정하기({ ...제한, 소속만: '' }, 조건).status, '됨');
});

test('사람이 넣은 「안 됨」은 같은 공고의 자동 「됨」보다 앞선다(11-23 솔데스크)', () => {
  const 판정 = { items: {
    [자격.열쇠('솔데스크 SAP 온라인 과정 영상 홍보 공모전')]: { title: '솔데스크 SAP 온라인 과정 영상 홍보 공모전', status: '됨', by: '카본' },
    '솔데스크sap온라인과정': { title: '솔데스크 SAP 온라인 과정', status: '안 됨', by: '수동' },
  } };
  assert.strictEqual(자격.판정찾기(판정, '솔데스크 SAP 온라인 과정 영상 홍보 공모전').status, '안 됨');
  assert.strictEqual(자격.판정찾기(판정, '다른 공모전'), null);
});
// 11-23 SHOWVY NEXT는 「SHOWVY 회원」만이라 「안 됨」이 되어 알림에서 빠졌다. 가입은 Google 로그인과 만 18세 확인뿐이라 유호님이 같은 날 출품했다.
// 누구나 무료로 가입하는 플랫폼의 회원 조건은 제한으로 세지 않고, 수강생처럼 실제로 소속이 필요한 조건만 「안 됨」이다.
const 쇼비문구 = '참가 자격 AI로 만든 드라마 시리즈가 있는 만 18세 이상 SHOWVY 회원이라면 누구나 참가할 수 있습니다. 참가비와 인원 제한은 없습니다.';
const 솔데스크문구 = '대상: 솔데스크 수강생 누구나!';
const 소속조건 = { 만나이: 40, 사는곳: ['서울'], 학생: false, 직장인: false, 사업자: true, 법인: false, 가지않는곳: [] };

test('무료로 가입하는 플랫폼 회원은 됨, 수강생은 안 됨, 가를 수 없으면 확인 필요(11-23 SHOWVY · 솔데스크)', () => {
  const 쇼비 = { ...빈제한, 소속만: 'SHOWVY 회원', 최소나이: 18 };
  const 솔데스크 = { ...빈제한, 소속만: '솔데스크 수강생' };
  const 됨 = 자격.판정하기({ ...쇼비, 소속종류: '무료가입' }, 소속조건);
  assert.strictEqual(됨.status, '됨');
  assert.match(됨.reason, /SHOWVY 회원 가입이 필요하다/);
  assert.deepStrictEqual(자격.판정하기({ ...솔데스크, 소속종류: '소속' }, 소속조건), { status: '안 됨', reason: '솔데스크 수강생만 응모할 수 있다' });
  assert.strictEqual(자격.판정하기({ ...쇼비, 소속종류: '모름' }, 소속조건).status, '확인 필요');
  assert.strictEqual(자격.판정하기({ ...쇼비, 소속종류: '무료가입', 최소나이: 50 }, 소속조건).status, '안 됨', '무료 가입이어도 나이 제한은 그대로다');
  // 소속종류가 없는 옛 판정은 낱말로 가른다. 회원은 확인 필요, 수강생 · 단체 소속 · 유료 계정은 안 됨.
  assert.strictEqual(자격.판정하기(쇼비, 소속조건).status, '확인 필요');
  assert.strictEqual(자격.판정하기(솔데스크, 소속조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 소속만: '경기도한의사회' }, 소속조건).status, '안 됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 소속만: 'paid ZenCreator account' }, 소속조건).status, '안 됨');
});

test('저장된 SHOWVY 「안 됨」은 다시 맞대면 확인 필요가 되고, 소속종류는 카본 답에서 받는다', () => {
  const 판정 = { items: {
    showvy: { title: 'SHOWVY NEXT', status: '안 됨', reason: 'SHOWVY 회원만 응모할 수 있다', by: '카본', quote: 쇼비문구, 제한: { ...빈제한, 소속만: 'SHOWVY 회원', 최소나이: 18 } },
  } };
  assert.strictEqual(자격.다시판정(판정, 소속조건), 1);
  assert.strictEqual(판정.items.showvy.status, '확인 필요');
  // 신청자 소속에 들면 다음 맞댐에서 됨이 된다(확인 필요도 다시 맞댄다).
  assert.strictEqual(자격.다시판정(판정, { ...소속조건, 소속: ['SHOWVY'] }), 1);
  assert.strictEqual(판정.items.showvy.status, '됨');
  const 답 = (원문, 소속만, 소속종류) => 자격.답읽기({ quote: 원문, 누구나: false, 지역: [], 소속만, 소속종류, 최소나이: -1, 최대나이: -1 }, 원문).제한;
  assert.strictEqual(답(쇼비문구, 'SHOWVY 회원', '무료가입').소속종류, '무료가입');
  assert.strictEqual(답(솔데스크문구, '솔데스크 수강생', '소속').소속종류, '소속');
  assert.strictEqual(답(솔데스크문구, '솔데스크 수강생', '아무거나').소속종류, '', '모르는 값은 버린다');
});

test('자격확인은 두 문구의 카본 답을 받아 SHOWVY는 됨, 솔데스크는 안 됨으로 쌓는다', async () => {
  const dir = 폴더();
  fs.writeFileSync(path.join(dir, '신청자조건.json'), JSON.stringify({ schema: 'synk-applicant-v1', ...소속조건 }));
  const 글 = { 'https://showvy.example.com/next': `<p>${쇼비문구}</p>`, 'https://soldesk.example.co.kr/n': `<p>${솔데스크문구}</p>` };
  const 물은글 = [];
  const carbon = async ({ prompt, schema }) => {
    물은글.push(prompt);
    assert.ok(schema.properties.cases.items.required.includes('소속종류'));
    const cases = [];
    if (prompt.includes('SHOWVY')) cases.push({ id: 자격.열쇠('SHOWVY NEXT AI 숏드라마 공모전'), quote: 'SHOWVY 회원이라면 누구나 참가할 수 있습니다.', 누구나: false, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 소속만: 'SHOWVY 회원', 소속종류: '무료가입', 최소나이: 18, 최대나이: -1, 현장지역: [] });
    if (prompt.includes('솔데스크')) cases.push({ id: 자격.열쇠('솔데스크 영상 홍보 공모전'), quote: 솔데스크문구, 누구나: false, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 소속만: '솔데스크 수강생', 소속종류: '소속', 최소나이: -1, 최대나이: -1, 현장지역: [] });
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases }) };
  };
  await 자격.자격확인(dir, [
    { 제목: 'SHOWVY NEXT AI 숏드라마 공모전', 주소: 'https://showvy.example.com/next' },
    { 제목: '솔데스크 영상 홍보 공모전', 주소: 'https://soldesk.example.co.kr/n' },
  ], { fetchPage: async u => ({ 됨: true, 글: 글[u] }), carbon, budgetMs: 600000 });
  const 판정 = 자격.판정읽기(dir);
  assert.strictEqual(자격.판정찾기(판정, 'SHOWVY NEXT AI 숏드라마 공모전').status, '됨');
  assert.strictEqual(자격.판정찾기(판정, '솔데스크 영상 홍보 공모전').status, '안 됨');
  assert.ok(물은글.every(p => p.includes('무료가입') && p.includes('OO 수강생 누구나')), '지시문이 무료 가입 회원과 수강생을 가른다');
});

test('기본값은 두 건씩 함께 읽고 두 건씩 묶어, 묶음이 차자마자 다음 읽기 전에 묻는다(처음 보는 공고를 먼저, 12-08 GA2 · GA4)', async () => {
  const dir = 폴더();
  const 옛 = '운영 조건 없는 옛 공모';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    [자격.열쇠(옛)]: { title: 옛, status: '됨', reason: '누구나', by: '카본', checkedAt: new Date().toISOString() },
  } }));
  const 차례 = [];
  let 동시 = 0, 최대동시 = 0;
  const fetchPage = async (u) => {
    차례.push('읽기 ' + u.split('/').pop());
    동시++; 최대동시 = Math.max(최대동시, 동시);
    await new Promise(r => setTimeout(r, 5));
    동시--;
    return { 됨: true, 글: '<p>응모자격: 전국 누구나</p>' };
  };
  const carbon = async ({ prompt }) => {
    const ids = [...prompt.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
    차례.push('묻기 ' + ids.length);
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: ids.map(id => ({ id, quote: '응모자격: 전국 누구나', 누구나: true, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 최소나이: -1, 최대나이: -1, 현장지역: [] })) }) };
  };
  const 후보 = [{ 제목: 옛, 주소: 'https://ex.kr/old' }, ...['a', 'b', 'c', 'd', 'e'].map(x => ({ 제목: `새 공모 ${x}`, 주소: `https://ex.kr/${x}` }))];
  const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, budgetMs: 600000 });
  assert.deepStrictEqual(차례, ['읽기 a', '읽기 b', '묻기 2', '읽기 c', '읽기 d', '묻기 2', '읽기 e', '읽기 old', '묻기 2']);
  assert.strictEqual(최대동시, 2, '두 건씩 함께 읽는다(batchSize를 넘지 않는다)');
  assert.deepStrictEqual([r.due, r.checked, r.asked, r.stopped], [6, 6, 3, undefined]);
});

test('카본 한도 오류(Individual quota reached)가 두 번 잇따르면 바로 그치고(stopped: quota) 남은 공고는 건드리지 않는다', async () => {
  const dir = 폴더();
  const 지금 = new Date('2026-12-07T03:00:00Z');
  let 물음 = 0;
  const carbon = async () => { 물음++; throw Error('Individual quota reached. Try again later.'); };
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  const 후보 = Array.from({ length: 20 }, (_, i) => ({ 제목: `한도 시험 공모 ${i}`, 주소: `https://ex.kr/q${i}` }));
  const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, budgetMs: 600000, 지금, batchSize: 2, concurrency: 1 });
  assert.strictEqual(물음, 2, '두 번 막히면 더 묻지 않는다');
  assert.strictEqual(r.stopped, 'quota');
  assert.strictEqual(r.asked, 0);
  const 판정 = 자격.판정읽기(dir);
  const 적힌 = 후보.filter(c => 자격.판정찾기(판정, c.제목));
  assert.deepStrictEqual(적힌.map(c => c.제목), 후보.slice(0, 4).map(c => c.제목), '물었던 두 묶음(네 건)만 적힌다');
  for (const c of 적힌) {
    const v = 자격.판정찾기(판정, c.제목);
    assert.strictEqual(v.status, '확인 필요');
    assert.match(v.reason, /카본 확인 실패: Individual quota reached/);
    assert.strictEqual(v.retry, true);
  }
  assert.ok(r.checked < 후보.length, `남은 공고를 다 읽지 않는다(${r.checked})`);

  // 로그인 오류도 같다. 한도 · 로그인이 아닌 오류는 그치지 않는다.
  const dir2 = 폴더();
  let 물음2 = 0;
  const r2 = await 자격.자격확인(dir2, 후보, { fetchPage, carbon: async () => { 물음2++; throw Error('401 Unauthorized: please log in'); }, budgetMs: 600000, 지금 });
  assert.deepStrictEqual([물음2, r2.stopped], [2, 'login']);
  const dir3 = 폴더();
  let 물음3 = 0;
  const r3 = await 자격.자격확인(dir3, 후보, { fetchPage, carbon: async () => { 물음3++; throw Error('구독 통로 실패 — agy가 빈 답을 냈다'); }, budgetMs: 600000, 지금 });
  assert.deepStrictEqual([물음3, r3.stopped], [10, undefined], '빈 답 같은 오류는 끝까지 묻는다(두 건씩 열 묶음)');

  // 한도 오류 사이에 성공이 끼면 다시 센다
  const dir4 = 폴더();
  const 답들 = ['quota', 'ok', 'quota', 'ok', 'quota'];
  let n4 = 0;
  const r4 = await 자격.자격확인(dir4, 후보.slice(0, 10), { fetchPage, budgetMs: 600000, 지금, batchSize: 2, concurrency: 1, carbon: async ({ prompt }) => {
    const 할 = 답들[n4++];
    if (할 === 'quota') throw Error('429 RESOURCE_EXHAUSTED');
    const ids = [...prompt.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
    return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: ids.map(id => ({ id, quote: '응모자격: 전국 누구나', 누구나: true, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 최소나이: -1, 최대나이: -1, 현장지역: [] })) }) };
  } });
  assert.deepStrictEqual([n4, r4.asked, r4.stopped], [5, 2, undefined]);

  assert.strictEqual(자격.한도또는로그인오류('You have exhausted your usage limit'), 'quota');
  assert.strictEqual(자격.한도또는로그인오류('카본 한도에 닿았다'), 'quota');
  assert.strictEqual(자격.한도또는로그인오류(Error('Not logged in. Run login first.')), 'login');
  assert.strictEqual(자격.한도또는로그인오류('Authentication failed'), 'login');
  assert.strictEqual(자격.한도또는로그인오류('agy가 빈 답을 냈다'), null);
});

const 됨답 = async ({ prompt }) => {
  const ids = [...prompt.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
  return { selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: ids.map(id => ({ id, quote: '응모자격: 전국 누구나', 누구나: true, 지역: [], 학생만: false, 직장인만: false, 단체만: false, 최소나이: -1, 최대나이: -1, 현장지역: [] })) }) };
};

test('카본 실패(retry) 공고의 확인 시각은 처음 실패 때 지금 - 7일 - 1초로 한 번 정하고, 회차를 거듭해도 과거로 밀거나 앞으로 당기지 않으며, 판정을 받으면 retry가 남지 않는다(12-08 GA1)', async () => {
  const dir = 폴더();
  const 제목 = '거듭 실패하는 공모';
  const 후보 = [{ 제목, 주소: 'https://ex.kr/r' }];
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  const 실패 = async () => { throw Error('구독 통로 실패 — agy가 빈 답을 냈다'); };
  const 시작 = Date.parse('2026-12-07T00:00:00Z');
  const 처음시각 = new Date(시작 - 7 * 864e5 - 1000).toISOString();
  let 물음 = 0;
  const 세며실패 = async () => { 물음++; return 실패(); };
  for (let 회 = 0; 회 < 4; 회++) {
    const 지금 = new Date(시작 + 회 * 6 * 3600e3);
    await 자격.자격확인(dir, 후보, { fetchPage, carbon: 세며실패, budgetMs: 600000, 지금 });
    const v = 자격.판정찾기(자격.판정읽기(dir), 제목);
    assert.strictEqual(v.retry, true);
    assert.strictEqual(v.checkedAt, 처음시각, `${회}회차: 처음 실패 시각을 그대로 둔다`);
  }
  assert.strictEqual(물음, 4, '실패한 공고는 회차마다 다시 묻는다');
  // 이번 회차에 묻지 않은 옛 retry 항목(후보 0건 · 다른 공고만 확인)은 시각을 앞으로 당기지 않는다
  const 판정 = 자격.판정읽기(dir);
  판정.items[자격.열쇠(제목)].checkedAt = '2026-11-20T00:00:00.000Z';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify(판정));
  const 지금2 = new Date(시작 + 864e5);
  await 자격.자격확인(dir, [], { fetchPage, carbon: 실패, budgetMs: 600000, 지금: 지금2 });
  assert.strictEqual(자격.판정찾기(자격.판정읽기(dir), 제목).checkedAt, '2026-11-20T00:00:00.000Z', '후보 0건이면 옛 실패 시각 그대로');
  await 자격.자격확인(dir, [{ 제목: '다른 공모 하나', 주소: 'https://ex.kr/o' }], { fetchPage, carbon: 실패, budgetMs: 600000, 지금: 지금2 });
  const 뒤 = 자격.판정읽기(dir);
  assert.strictEqual(자격.판정찾기(뒤, 제목).checkedAt, '2026-11-20T00:00:00.000Z', '다른 공고만 확인한 회차도 옛 실패 시각 그대로');
  assert.strictEqual(자격.판정찾기(뒤, '다른 공모 하나').checkedAt, new Date(+지금2 - 7 * 864e5 - 1000).toISOString(), '새로 실패한 공고는 지금 - 7일 - 1초');
  // 옛 retry 항목이 다시 실패해도 과거 시각을 앞으로 끌어올리지 않는다
  await 자격.자격확인(dir, 후보, { fetchPage, carbon: 실패, budgetMs: 600000, 지금: 지금2 });
  assert.strictEqual(자격.판정찾기(자격.판정읽기(dir), 제목).checkedAt, '2026-11-20T00:00:00.000Z');
  // 성공하면 새 객체로 적어 retry가 남지 않는다
  await 자격.자격확인(dir, 후보, { fetchPage, carbon: 됨답, budgetMs: 600000, 지금: 지금2 });
  const v = 자격.판정찾기(자격.판정읽기(dir), 제목);
  assert.strictEqual(v.status, '됨');
  assert.strictEqual(v.retry, undefined);
  assert.strictEqual(v.checkedAt, 지금2.toISOString());
});

test('보는 차례: 처음 보는 공고, 카본이 답하지 못한 공고, 마감 7일 안쪽, 다시 볼 「확인 필요」 순이다(12-25)', async () => {
  const dir = 폴더();
  const 지금 = new Date('2026-12-25T00:00:00Z');
  const 옛 = (날) => new Date(+지금 - 날 * 864e5 - 1000).toISOString();
  const 판정 = { 곧닫힘: { status: '됨', checkedAt: 옛(2), 공고: { 마감: '2026-12-28' } }, 답없음: { status: '확인 필요', retry: true, checkedAt: 옛(7) }, 다시볼것: { status: '확인 필요', checkedAt: 옛(9) } };
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1',
    items: Object.fromEntries(Object.entries(판정).map(([이름, v]) => [자격.열쇠(이름 + ' 공모'), { title: 이름 + ' 공모', reason: '앞 회차', by: '카본', ...v }])) }));
  const 물은 = [];
  await 자격.자격확인(dir, ['다시볼것', '곧닫힘', '답없음', '새로봄'].map((이름, i) => ({ 제목: 이름 + ' 공모', 주소: 'https://ex.kr/' + i, 마감: '2027-01-20' })), {
    fetchPage: async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' }), budgetMs: 600000, 지금, batchSize: 1, concurrency: 1,
    carbon: async (x) => { 물은.push(/"id":"([^"]+)"/.exec(x.prompt)[1]); return 됨답(x); },
  });
  assert.deepStrictEqual(물은, ['새로봄', '답없음', '곧닫힘', '다시볼것'].map((이름) => 자격.열쇠(이름 + ' 공모')));
});

test('앞서 정한 「안 됨」 · 「됨」은 카본 실패(retry)로 「확인 필요」가 되지 않고 확인 시각도 그대로다(12-08 GA1)', async () => {
  const dir = 폴더();
  const 옛때 = '2026-11-20T00:00:00.000Z';
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: {
    [자격.열쇠('정해진 안 됨 공모')]: { title: '정해진 안 됨 공모', status: '안 됨', reason: '제천시 거주자만', by: '카본', checkedAt: 옛때 },
    [자격.열쇠('정해진 됨 공모')]: { title: '정해진 됨 공모', status: '됨', reason: '누구나', by: '카본', checkedAt: 옛때 },
  } }));
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  await 자격.자격확인(dir, [{ 제목: '정해진 안 됨 공모', 주소: 'https://ex.kr/n' }, { 제목: '정해진 됨 공모', 주소: 'https://ex.kr/y' }], {
    fetchPage, carbon: async () => { throw Error('agy가 빈 답을 냈다'); }, budgetMs: 600000, 지금: new Date('2026-12-08T00:00:00Z'),
  });
  const 판정 = 자격.판정읽기(dir);
  const 안됨 = 자격.판정찾기(판정, '정해진 안 됨 공모'), 됨 = 자격.판정찾기(판정, '정해진 됨 공모');
  assert.deepStrictEqual([안됨.status, 안됨.checkedAt, 안됨.retry], ['안 됨', 옛때, undefined]);
  assert.deepStrictEqual([됨.status, 됨.checkedAt, 됨.retry], ['됨', 옛때, undefined]);
  assert.match(안됨.retryReason, /카본 확인 실패/);
});

test('묶음이 차면 남은 시간이 촉박해도 다음 읽기보다 먼저 묻는다(110초 남음, 12-08 GA2)', async () => {
  // 시계를 시험이 쥔다. 첫 바퀴(a · b) 읽기는 10초, 다음 바퀴(c · d)는 40초 걸린다. 옛 차례는 찬 묶음(a · b)을 두고 c · d를 먼저 읽어
  // 남은 시간이 60초(묻기 시한 20초 < 30초)로 떨어져 한 묶음도 묻지 못했다.
  const 진짜 = Date.now;
  let 시계 = 1_000_000_000_000;
  Date.now = () => 시계;
  try {
    const dir = 폴더();
    const 차례 = [];
    const 걸림 = { a: 5000, b: 5000 };
    const fetchPage = async (u) => { const x = u.split('/').pop(); 차례.push('읽기 ' + x); 시계 += 걸림[x] ?? 20000; return { 됨: true, 글: '<p>응모자격: 전국 누구나</p>' }; };
    const carbon = async (o) => { 차례.push('묻기'); 시계 += 1000; return 됨답(o); };
    const 후보 = ['a', 'b', 'c', 'd', 'e', 'f'].map(x => ({ 제목: `촉박 공모 ${x}`, 주소: `https://ex.kr/${x}` }));
    const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, budgetMs: 110000, concurrency: 2 });
    assert.deepStrictEqual(차례.slice(0, 3), ['읽기 a', '읽기 b', '묻기'], '찬 묶음을 다음 읽기 전에 묻는다');
    assert.strictEqual(r.asked, 1, '준비된 첫 묶음은 묻고, 시간이 모자란 뒤 묶음은 묻지 않는다');
    const 판정 = 자격.판정읽기(dir);
    assert.strictEqual(자격.판정찾기(판정, '촉박 공모 a').status, '됨');
    assert.strictEqual(자격.판정찾기(판정, '촉박 공모 b').status, '됨');
  } finally { Date.now = 진짜; }
});

test('글 합이 글한도를 넘으면 두 건이 안 되어도 따로 묻는다(기본 7,000자, 12-08 실측 빈 답)', async () => {
  const 길이들 = [];
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나 ' + '가'.repeat(600) + '</p>' });
  const carbon = async (o) => { 길이들.push([...o.prompt.matchAll(/"id":"([^"]+)"/g)].length); return 됨답(o); };
  const 후보 = ['a', 'b', 'c'].map(x => ({ 제목: `긴 공모 ${x}`, 주소: `https://ex.kr/${x}` }));
  await 자격.자격확인(폴더(), 후보, { fetchPage, carbon, budgetMs: 600000, 글한도: 500 });
  assert.deepStrictEqual(길이들, [1, 1, 1], '글한도를 넘는 둘은 한 건씩');
  길이들.length = 0;
  await 자격.자격확인(폴더(), 후보, { fetchPage, carbon, budgetMs: 600000 });
  assert.deepStrictEqual(길이들, [2, 1], '기본 글한도(7,000자) 안이면 두 건씩');
});

test('한도 · 로그인 오류는 제미나이구독호출의 넘길까닭과 같은 말을 알아듣고, 두 번 잇따르면 그친다(12-08 GA5)', async () => {
  for (const m of ['Too many requests', 'Rate-limit exceeded', '429', 'RESOURCE_EXHAUSTED', 'quota exhausted', '사용량 한도에 닿음']) assert.strictEqual(자격.한도또는로그인오류(m), 'quota', m);
  for (const m of ['not signed in', 'UNAUTHENTICATED', '401', 'Unauthorized', 'authentication failed']) assert.strictEqual(자격.한도또는로그인오류(m), 'login', m);
  assert.strictEqual(자격.한도또는로그인오류('port 4290 busy'), null, '숫자 일부는 429가 아니다');
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  const 후보 = Array.from({ length: 12 }, (_, i) => ({ 제목: `분류 시험 공모 ${i}`, 주소: `https://ex.kr/k${i}` }));
  for (const [말, 기대] of [['Too many requests', 'quota'], ['Error: not signed in', 'login']]) {
    let n = 0;
    const r = await 자격.자격확인(폴더(), 후보, { fetchPage, budgetMs: 600000, carbon: async () => { n++; throw Error(말); } });
    assert.deepStrictEqual([n, r.stopped, r.asked], [2, 기대, 0], 말);
  }
});

test('읽기 조각은 batchSize를 넘지 않아, 먼저 준비된 두 건 묶음이 늦은 읽기를 기다리지 않고 바로 묻힌다(110초 남음, 12-08 GA4)', async () => {
  // 시계를 시험이 쥔다. 함께 읽는 공고는 같은 때 시작해 가장 늦은 것이 끝날 때 끝난다. 1 · 2번은 2초, 3 · 4번은 44초.
  // 옛 기본(네 건 함께 읽기)은 44초 뒤(66초 남음, 묻기 시한 26초 < 30초)에야 묶음을 보아 한 번도 묻지 못했다.
  const 진짜 = Date.now;
  try {
    for (const 선택 of [{}, { concurrency: 4, batchSize: 2 }]) {
      let 시계 = 1_000_000_000_000;
      Date.now = () => 시계;
      const dir = 폴더();
      const 차례 = [];
      const 걸림 = { 1: 2000, 2: 2000, 3: 44000, 4: 44000 };
      let 묻던때 = null;
      const fetchPage = async (u) => {
        const x = u.split('/').pop(), 시작 = 시계;
        차례.push('읽기 ' + x);
        await Promise.resolve();
        시계 = Math.max(시계, 시작 + 걸림[x]);
        return { 됨: true, 글: '<p>응모자격: 전국 누구나</p>' };
      };
      const carbon = async (o) => { 차례.push('묻기'); 묻던때 ??= 시계; 시계 += 1000; return 됨답(o); };
      const 후보 = [1, 2, 3, 4].map(x => ({ 제목: `늦은 읽기 공모 ${x}`, 주소: `https://ex.kr/${x}` }));
      const 시작 = 시계;
      const r = await 자격.자격확인(dir, 후보, { fetchPage, carbon, budgetMs: 110000, ...선택 });
      const 이름 = JSON.stringify(선택);
      assert.deepStrictEqual(차례.slice(0, 3), ['읽기 1', '읽기 2', '묻기'], 이름);
      assert.strictEqual(묻던때 - 시작, 2000, `108초 남았을 때 바로 묻는다 ${이름}`);
      assert.ok(r.asked >= 1, 이름);
      const 판정 = 자격.판정읽기(dir);
      assert.strictEqual(자격.판정찾기(판정, '늦은 읽기 공모 1').status, '됨', 이름);
      assert.strictEqual(자격.판정찾기(판정, '늦은 읽기 공모 2').status, '됨', 이름);
    }
  } finally { Date.now = 진짜; }
});

test('일반 재시도 소진(Transient retries exhausted)은 한도 오류가 아니어서 두 번 잇따라도 회차를 그치지 않는다(12-08 GA2)', async () => {
  assert.strictEqual(자격.한도또는로그인오류('Transient retries exhausted'), null);
  assert.strictEqual(자격.한도또는로그인오류(Error('Transient retries exhausted after 3 attempts')), null);
  for (const m of ['quota exhausted', 'credit exhausted', 'Capacity exhausted', 'rate limit exhausted', 'RESOURCE_EXHAUSTED']) assert.strictEqual(자격.한도또는로그인오류(m), 'quota', m);
  const fetchPage = async () => ({ 됨: true, 글: '<p>응모자격: 전국 누구나</p>' });
  const 후보 = Array.from({ length: 6 }, (_, i) => ({ 제목: `재시도 소진 공모 ${i}`, 주소: `https://ex.kr/t${i}` }));
  let n = 0;
  const dir = 폴더();
  const r = await 자격.자격확인(dir, 후보, { fetchPage, budgetMs: 600000, carbon: async (o) => { n++; if (n <= 2) throw Error('Transient retries exhausted'); return 됨답(o); } });
  assert.deepStrictEqual([n, r.asked, r.stopped], [3, 1, undefined]);
  const 판정 = 자격.판정읽기(dir);
  for (const i of [4, 5]) assert.strictEqual(자격.판정찾기(판정, `재시도 소진 공모 ${i}`).status, '됨', `세 번째 묶음 ${i}`);
  for (const i of [0, 1]) assert.strictEqual(자격.판정찾기(판정, `재시도 소진 공모 ${i}`).retry, true);
});

// ── 12-08: 조기 마감 · 유료 툴 필수 · 수상 편수 · 참가 보상 ──
const 조기원문 = '응모자격: 누구나 참가 신청은 선착순 100팀으로 12월 5일 모집 마감되었습니다. 총 22편 선정, 참가자 전원 기프티콘 증정';

test('원문 조기 마감(인용 일치)은 자격과 상관없이 안 됨이고, 인용이 원문에 없으면 조기 마감으로 보지 않는다(12-08)', () => {
  const 답 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '선착순 100팀으로 12월 5일 모집 마감되었습니다' }, 조기원문);
  assert.strictEqual(답.공고.조기마감, true);
  assert.strictEqual(답.공고.조기마감quote, '선착순 100팀으로 12월 5일 모집 마감되었습니다');
  assert.deepStrictEqual(자격.판정하기(답.제한, 조건, 답.공고), { status: '안 됨', reason: '선착순 조기 마감 또는 접수 종료된 공고다' });
  const 지어냄 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '접수가 종료되었습니다' }, 조기원문);
  assert.strictEqual(지어냄.공고.조기마감, undefined, '원문에 없는 인용은 조기 마감이 아니다');
  assert.strictEqual(자격.판정하기(지어냄.제한, 조건, 지어냄.공고).status, '됨');
  assert.strictEqual(자격.판정하기({ ...빈제한, 누구나: true }, 조건).status, '됨', '3번째 인자 없이도 그대로다');
  // 다시판정: 제한이 없어도 조기 마감이 저장돼 있으면 안 됨
  const 판정 = { items: { x: { title: 'x', status: '확인 필요', reason: '못 읽음', by: '카본', 공고: { 조기마감: true } },
    y: { title: 'y', status: '됨', reason: '누구나', by: '카본', 제한: { ...빈제한, 누구나: true }, 공고: { 조기마감: true } } } };
  assert.strictEqual(자격.다시판정(판정, 조건), 2);
  assert.strictEqual(판정.items.x.status, '안 됨');
  assert.strictEqual(판정.items.y.reason, '선착순 조기 마감 또는 접수 종료된 공고다');
});

test('미래 · 가정의 조기 마감(「선착순 조기 마감될 수 있습니다」, 조기마감: false)은 빼지 않는다(12-08)', () => {
  const 원문 = '응모자격: 누구나 참가 신청은 선착순으로 받으며 인원 초과 시 선착순 조기 마감될 수 있습니다';
  const 답 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: false, 조기마감quote: '' }, 원문);
  assert.strictEqual(답.공고.조기마감, undefined);
  assert.strictEqual(자격.판정하기(답.제한, 조건, 답.공고).status, '됨');
  assert.match(자격.공고문장(원문), /선착순/, '조기 마감 낱말 둘레를 카본에 보낸다');
  assert.match(자격.공고문장(조기원문), /모집 마감되었습니다/);
});

test('자격 문장이 없어도 원문 조기 마감이 확인되면 「확인 필요」가 아니라 안 됨으로 정한다(12-08)', async () => {
  const dir = 폴더();
  const 원문 = '<p>접수 기간: 2026. 12. 1. ~ 12. 20. 참가 신청은 선착순 마감되었습니다. 상금 총 500만 원</p>';
  const fetchPage = async () => ({ 됨: true, 글: 원문 });
  const carbon = async () => ({ selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id: 자격.열쇠('선착순 닫힌 해커톤'), quote: '', 누구나: false, 지역: [], 최소나이: -1, 최대나이: -1,
    조기마감: true, 조기마감quote: '참가 신청은 선착순 마감되었습니다.' }] }) });
  await 자격.자격확인(dir, [{ 제목: '선착순 닫힌 해커톤', 주소: 'https://closed.example.kr/n' }], { fetchPage, carbon, budgetMs: 600000 });
  const v = 자격.판정찾기(자격.판정읽기(dir), '선착순 닫힌 해커톤');
  assert.strictEqual(v.status, '안 됨');
  assert.strictEqual(v.reason, '선착순 조기 마감 또는 접수 종료된 공고다');
  assert.strictEqual(v.quote, '참가 신청은 선착순 마감되었습니다.');
  assert.strictEqual(v.공고.조기마감, true);
});

test('유료 툴 결제 필수(인용 일치)는 공고.유료툴필수로 저장하되 자격은 됨으로 둔다(지도가 경고하고 추천에서 뺀다, 12-08)', async () => {
  const dir = 폴더();
  const 원문 = '<p>응모자격: 누구나</p><p>출품작은 반드시 주최사 플랫폼 유료 구독(월 30,000원) 결제 후 제작해야 합니다. 무료 체험은 제공하지 않습니다.</p>';
  const fetchPage = async () => ({ 됨: true, 글: 원문 });
  const carbon = async () => ({ selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id: 자격.열쇠('유료 플랫폼 공모'), quote: '응모자격: 누구나', 누구나: true, 지역: [], 최소나이: -1, 최대나이: -1,
    유료툴필수: true, 유료툴quote: '출품작은 반드시 주최사 플랫폼 유료 구독(월 30,000원) 결제 후 제작해야 합니다.' }] }) });
  await 자격.자격확인(dir, [{ 제목: '유료 플랫폼 공모', 주소: 'https://paid.example.kr/n' }], { fetchPage, carbon, budgetMs: 600000 });
  const v = 자격.판정찾기(자격.판정읽기(dir), '유료 플랫폼 공모');
  assert.strictEqual(v.status, '됨');
  assert.strictEqual(v.공고.유료툴필수, true);
  assert.match(v.공고.유료툴quote, /유료 구독/);
  // 인용이 원문에 없으면 유료툴필수로 보지 않는다
  const 답 = 자격.답읽기({ quote: '응모자격: 누구나', 유료툴필수: true, 유료툴quote: '참가비 5만 원' }, 원문);
  assert.strictEqual(답.공고.유료툴필수, undefined);
});

test('수상편수 · 참가보상은 정상 값만 받고 범위 밖 값은 버린다(12-08)', () => {
  const 받음 = 자격.답읽기({ quote: '응모자격: 누구나', 수상편수: 22, 참가보상: true }, 조기원문);
  assert.strictEqual(받음.공고.수상편수, 22);
  assert.strictEqual(받음.공고.참가보상, true);
  for (const n of [-1, 0, 10000, 3.5, '22']) assert.strictEqual(자격.답읽기({ quote: '응모자격: 누구나', 수상편수: n }, 조기원문).공고.수상편수, undefined, String(n));
  assert.strictEqual(자격.답읽기({ quote: '응모자격: 누구나', 참가보상: 'true' }, 조기원문).공고.참가보상, undefined);
});

test('12-08 검수 보강(GA3·GA4·GA7·GA8·A3 · r2 GA1·GA2·GA6): 미래 가정 조기마감 차단, 확정 조기종료+대기 가능 유지, 자격 인용 불일치 시 조기마감 보존, 없는 날짜 차단, 접수 재개 시각 검증 및 파일 해제', async () => {
  // GA8 · r3 GA1: 카본이 미래·가정 문구(「모집 마감될 수 있습니다」 포함)에 조기마감: true를 줘도 코드가 차단한다
  const 가정원문 = '응모자격: 누구나 참가 신청은 인원 초과 시 선착순 조기 마감될 수 있습니다.';
  const 오판방어 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '선착순 조기 마감될 수 있습니다' }, 가정원문);
  assert.strictEqual(오판방어.공고.조기마감, undefined);
  assert.strictEqual(자격.판정하기(오판방어.제한, 조건, 오판방어.공고).status, '됨');
  const 모집가정원문 = '응모자격: 누구나 정원이 찰 경우 모집 마감될 수 있습니다.';
  const 모집오판방어 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '정원이 찰 경우 모집 마감될 수 있습니다.' }, 모집가정원문);
  assert.strictEqual(모집오판방어.공고.조기마감, undefined);
  assert.strictEqual(자격.판정하기(모집오판방어.제한, 조건, 모집오판방어.공고).status, '됨');
  // Fable 5.2 결함 2 · r4 GA1·GA3: 조건부 예고(「조기 마감 가능」 포함)는 차단하되, 끝이 명백한 종료 확정이면 유지한다
  for (const 문구 of ['인원 마감 시 조기 종료됩니다', '선착순 조기 마감될 수 있으니 접수 마감 전에 신청해 주세요', '신청 상황에 따라 조기 마감 가능']) {
    const 컷 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감상태: '종료확정', 조기마감: true, 조기마감quote: 문구 }, `응모자격: 누구나 ${문구}`);
    assert.strictEqual(컷.공고.조기마감, undefined, 문구);
  }
  const 복합종료 = '정원 초과 시 조기 마감한다는 공지에 따라 이번 모집은 조기 종료되었습니다.';
  assert.strictEqual(자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감상태: '종료확정', 조기마감: true, 조기마감quote: 복합종료 }, `응모자격: 누구나 ${복합종료}`).공고.조기마감, true);
  assert.strictEqual(자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감상태: '조건부예고', 조기마감: true, 조기마감quote: '모집 마감되었습니다' }, 조기원문).공고.조기마감, undefined);

  // Fable 5.2 결함 1 · r4 GA4: 원문에서 닫힘 문구가 사라졌을 때만 고착을 해제하고, 기존 닫힘 문구가 그대로 있으면 카본 오타로 해제하지 않는다
  const 고착폴더 = 폴더();
  fs.writeFileSync(path.join(고착폴더, '자격판정.json'), JSON.stringify({
    schema: 'synk-contest-eligibility-v1',
    items: {
      [자격.열쇠('무자격 재오픈 공모')]: { title: '무자격 재오픈 공모', status: '안 됨', reason: 자격.조기마감판정.reason, by: '카본', checkedAt: '2026-11-01T00:00:00Z', 공고: { 조기마감: true, 조기마감quote: '접수가 마감되었습니다' } },
      [자격.열쇠('여전히 닫힌 공모')]: { title: '여전히 닫힌 공모', status: '안 됨', reason: 자격.조기마감판정.reason, by: '카본', checkedAt: '2026-11-01T00:00:00Z', 공고: { 조기마감: true, 조기마감quote: '접수가 마감되었습니다.' } },
    },
  }));
  await 자격.자격확인(고착폴더, [
    { 제목: '무자격 재오픈 공모', 주소: 'https://reopen2.example.kr/n' },
    { 제목: '여전히 닫힌 공모', 주소: 'https://stillclosed.example.kr/n' },
  ], {
    fetchPage: async (u) => ({ 됨: true, 글: u.includes('reopen2') ? '<p>접수 기간: 2026. 12. 1. ~ 12. 25. 상금 총 500만 원</p>' : '<p>접수 기간: 2026. 12. 1. ~ 12. 25. 접수가 마감되었습니다.</p>' }),
    carbon: async () => ({
      selectedModel: 'gemini-4-carbon-high',
      text: JSON.stringify({
        cases: [
          { id: 자격.열쇠('무자격 재오픈 공모'), quote: '', 조기마감상태: '없음', 조기마감: false, 조기마감quote: '' },
          { id: 자격.열쇠('여전히 닫힌 공모'), quote: '', 조기마감상태: '종료확정', 조기마감: true, 조기마감quote: '접수가 마감되었습니다!' },
        ],
      }),
    }),
    지금: new Date('2026-12-08T02:00:00Z'), budgetMs: 600000,
  });
  const 풀림 = 자격.판정찾기(자격.판정읽기(고착폴더), '무자격 재오픈 공모');
  assert.strictEqual(풀림.status, '확인 필요');
  assert.strictEqual(풀림.공고.조기마감, undefined);
  const 유지됨 = 자격.판정찾기(자격.판정읽기(고착폴더), '여전히 닫힌 공모');
  assert.strictEqual(유지됨.status, '안 됨', 'r4 GA4: 기존 닫힘 문구가 원문에 그대로 있으면 오타 탈락으로 해제하지 않는다');
  assert.strictEqual(유지됨.공고.조기마감, true);

  // r2 GA2: 「정원 초과로 조기 종료되어 대기 신청만 가능합니다.」는 확정 조기 마감으로 유지한다
  const 대기원문 = '응모자격: 누구나 정원 초과로 조기 종료되어 대기 신청만 가능합니다.';
  const 대기판 = 자격.답읽기({ quote: '응모자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '정원 초과로 조기 종료되어 대기 신청만 가능합니다.' }, 대기원문);
  assert.strictEqual(대기판.공고.조기마감, true);

  // GA7: 자격 인용 띄어쓰기가 어긋나도 원문 일치 조기 마감은 살린다
  const 어긋남 = 자격.답읽기({ quote: '응모 자격: 누구나', 누구나: true, 조기마감: true, 조기마감quote: '선착순 100팀으로 12월 5일 모집 마감되었습니다' }, 조기원문);
  assert.ok(어긋남);
  assert.strictEqual(어긋남.quote, '');
  assert.strictEqual(어긋남.공고.조기마감, true);

  // A3: 존재하지 않는 날짜(2026-02-30)는 마감으로 받지 않는다
  const 거짓날 = 자격.답읽기({ quote: '응모자격: 누구나', 마감: '2026-02-30', 마감quote: '응모자격: 누구나' }, 조기원문);
  assert.strictEqual(거짓날.공고.마감, '');

  // GA3 · r2 GA1 · r2 GA6: 회차 시각 없는 accepting: true는 재개로 보지 않고, 최신 보고서 시각이 있을 때만 조기마감과 옛 마감을 해제하며 자격확인 파일도 갱신한다
  const 닫힌판정 = {
    title: '재개 해커톤', status: '안 됨', reason: 자격.조기마감판정.reason, by: '카본',
    checkedAt: '2026-12-07T00:00:00Z',
    제한: { ...빈제한, 누구나: true }, 공고: { 마감: '2026-12-08', 마감quote: '12월 8일', 조기마감: true, 조기마감quote: '조기 마감되었습니다' },
  };
  assert.strictEqual(자격.접수재개됨(닫힌판정, { accepting: true }), false, 'r2 GA1: 시각 없는 보고서는 조기마감을 뒤집지 않는다');
  assert.strictEqual(자격.접수재개됨(닫힌판정, { accepting: true, acceptingAt: '2026-12-08T01:00:00Z' }), true);
  assert.strictEqual(자격.접수재개됨(닫힌판정, { accepting: true, acceptingAt: '2026-12-06T01:00:00Z' }), false);
  const 열림 = 자격.조기마감해제(닫힌판정, 조건, { deadline: { date: '2026-12-20' } });
  assert.strictEqual(열림.status, '됨');
  assert.strictEqual(열림.공고.조기마감, undefined);
  assert.strictEqual(열림.공고.마감, undefined, 'r2 GA6: 새 보고서 마감 날짜가 다르면 과거 닫힌 시절의 옛 마감도 비운다');
  const 같은날판정 = { ...닫힌판정, 공고: { 마감: '2026-12-20 17:00', 마감quote: '12월 20일 17시', 조기마감: true, 조기마감quote: '조기 마감되었습니다' } };
  assert.strictEqual(자격.조기마감해제(같은날판정, 조건, { deadline: { date: '2026-12-20' }, acceptingAt: '2026-12-20T10:00:00+09:00' }).공고.마감, '2026-12-20 17:00', 'r3 GA2: 마감 전 재개 보고서가 같은 날 날짜만 주면 확인된 마감 시각을 보존한다');
  assert.strictEqual(자격.조기마감해제(같은날판정, 조건, { deadline: { date: '2026-12-20' }, acceptingAt: '2026-12-20T18:00:00+09:00' }).공고.마감, undefined, 'r4 GA2: 기존 마감 시각(17시)을 지나 재개(18시)했으면 지난 시각을 비운다');
  const dir = 폴더();
  fs.writeFileSync(path.join(dir, '자격판정.json'), JSON.stringify({ schema: 'synk-contest-eligibility-v1', items: { [자격.열쇠('재개 해커톤')]: 닫힌판정 } }));
  const r = await 자격.자격확인(dir, [{
    제목: '재개 해커톤', 주소: 'https://reopen.example.kr/n', 마감: '2026-12-20',
    그록공고: { accepting: true, acceptingAt: '2026-12-08T01:00:00Z' },
  }], {
    fetchPage: async () => ({ 됨: true, 글: '<p>응모자격: 누구나 접수마감 2026-12-20</p>' }),
    carbon: async () => ({ selectedModel: 'gemini-4-carbon-high', text: JSON.stringify({ cases: [{ id: 자격.열쇠('재개 해커톤'), quote: '응모자격: 누구나', 누구나: true, 마감: '2026-12-20', 마감quote: '2026-12-20' }] }) }),
    지금: new Date('2026-12-08T02:00:00Z'), budgetMs: 600000,
  });
  assert.strictEqual(r.checked, 1, 'r2 GA6: 7일 안쪽이어도 재개 공고는 즉시 다시 확인한다');
  const 저장됨 = 자격.판정찾기(자격.판정읽기(dir), '재개 해커톤');
  assert.strictEqual(저장됨.status, '됨');
  assert.strictEqual(저장됨.공고.마감, '2026-12-20');
  assert.strictEqual(저장됨.공고.조기마감, undefined);
});
