'use strict';
/* 조사관 둘째 판: 사업계획서 읽은 결과에서 「우리 일」 세 칸 뽑기(oss-plan.cjs, 설계 8.1절). 계획서 글은 모두 지어낸 것이다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const P = require('../src/oss-plan.cjs');
const biz = require('../src/office-feature-bizplan.cjs');
const ck = require('../src/office-bizplan-check.cjs');
const { createFeatureStore } = require('../src/office-features.cjs');
const { makeParts, fromParts, section, para } = require('./fixtures/bizplan-hwpx.cjs');

const roots = [];
test.after(async () => { for (const r of roots) await fs.rm(r, { recursive: true, force: true }); });

/* 줄 목록을 읽은 결과 꼴로. 「## 」는 제목 줄, 「| 」로 시작하면 표 행, {text, ...}는 그대로 */
function readOf(lines) {
  const paragraphs = lines.map(l => (typeof l === 'string'
    ? { text: l.replace(/^#{1,3} /, ''), heading: /^#{1,3} /.test(l), toc: false, inTable: l.startsWith('|') }
    : { heading: false, toc: false, inTable: false, ...l }));
  const sections = [];
  paragraphs.forEach((p, i) => { if (p.heading) sections.push({ id: 's' + sections.length, title: p.text, head: i, paras: [] }); else if (sections.length) sections[sections.length - 1].paras.push(i); });
  return { paragraphs, sections };
}
/* 계획서 파일을 사업계획서 기능처럼 읽어 읽은 결과 꼴로(제목 줄과 묶음은 사업계획서 검사기가 정한다) */
async function readFile(file) {
  const plan = await biz.readPlan(fs, file);
  const paragraphs = plan.paragraphs.map(p => ({ text: p.text, level: p.level, toc: p.toc, inTable: p.inTable }));
  const sections = ck.sections(paragraphs);
  const heads = new Set(sections.map(s => s.head).filter(x => x != null));
  return { paragraphs: plan.paragraphs.map((p, i) => ({ text: p.text, heading: heads.has(i), toc: p.toc, inTable: p.inTable, ...(p.role ? { role: p.role } : {}), ...(p.cell ? { cell: p.cell } : {}) })), sections };
}

test('칸 이름 견주기: 번호 · 꾸밈표 · 괄호 · 띄어쓰기를 떼고 본다', () => {
  assert.equal(P.labelKey('Ⅱ. 창업 아이템 개요(요약)'), '창업아이템개요');
  assert.equal(P.labelKey('□ 1-2. 제품·서비스명 :'), '제품서비스명');
  assert.deepEqual(P.fieldOf('① 아이템 개요'), { k: 'work', idx: 0 });
  assert.equal(P.fieldOf('사업 내용')?.k, 'work');
  assert.equal(P.fieldOf('제품 및 서비스 소개')?.k, 'make');
  assert.equal(P.fieldOf('수익 모델')?.k, 'make');
  assert.equal(P.fieldOf('활용 기술')?.k, 'tools');
  assert.equal(P.fieldOf('개발 환경')?.k, 'tools');
  assert.equal(P.fieldOf('문제 인식'), null);
  assert.equal(P.fieldOf('팀 구성 및 역량'), null);
  assert.equal(P.fieldOf('아이템 개요를 이 칸에 아주 길게 적어 주시기 바랍니다 반드시'), null, '긴 글은 칸 이름이 아니다');
});

test('두 문장 · 180자로 줄이고, 상호는 「사업계획서 · 예비창업 · 지원 · 판 표시」를 뗀다', () => {
  assert.equal(P.clip('첫 문장입니다. 둘째 문장입니다. 셋째 문장입니다.'), '첫 문장입니다. 둘째 문장입니다.');
  const long = '가'.repeat(300) + '.';
  assert.equal(P.clip(long).length, 180); assert.ok(P.clip(long).endsWith('…'));
  const name = t => P.bizName([{ text: t, toc: false }]);
  assert.equal(name('# 꽃마중 예비창업패키지 사업계획서 (최종) v3'), '꽃마중');
  assert.equal(name('꼬리마실 지원사업 사업계획서'), '꼬리마실');
  assert.equal(name('2026년 상반기 회의록'), '', '계획서 제목이 아니면 상호를 짓지 않는다');
});

test('도구 이름: 자주 나온 차례, 영문 · 한글 이름은 하나로, 열 개까지', () => {
  // 엑셀(엑셀 둘 + Excel 하나)이 노션(노션 + Notion)보다 많다. 이름은 먼저 나온 쪽으로 쓴다
  assert.deepEqual(P.toolNames('노션에 적고 Notion 표로 옮깁니다. 엑셀도 씁니다. Excel, 엑셀, 피그마.'), ['엑셀', '노션', '피그마']);
  assert.deepEqual(P.toolNames('Flutter, Firebase, 카카오맵 API를 씁니다. 결제는 토스페이먼츠.'), ['Flutter', 'Firebase', '카카오맵 API', '토스페이먼츠']);
  assert.deepEqual(P.toolNames('claude code와 Claude를 씁니다'), ['Claude Code', 'Claude']);
  assert.deepEqual(P.toolNames('unity라는 말이 들어간 community 글'), ['Unity'], '낱말 경계를 본다');
  const many = 'Notion Figma Canva Slack Discord Zoom Zapier n8n Airtable Excel Python React Docker';
  assert.equal(P.toolNames(many).length, 10);
  assert.deepEqual(P.toolNames('특별한 도구 없이 손으로 합니다'), []);
});

test('표의 칸 이름(HWPX 칸 자리): 왼쪽 칸 이름의 오른쪽 칸이 값이다. 실제 HWPX 파일을 사업계획서 기능처럼 읽는다', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'oss-plan-')); roots.push(root);
  const cell = (r, c, body) => '<hp:tc><hp:subList>' + body + '</hp:subList><hp:cellAddr rowAddr="' + r + '" colAddr="' + c + '"/><hp:cellSpan rowSpan="1" colSpan="1"/></hp:tc>';
  const tbl = '<hp:tbl rowCnt="3" colCnt="2"><hp:tr>' + cell(0, 0, para('□ 아이템 개요')) + cell(0, 1, para('동네 빵집의 남은 빵을 저녁에 반값으로 잇는 앱입니다.')) + '</hp:tr>' +
    '<hp:tr>' + cell(1, 0, para('제품·서비스명')) + cell(1, 1, para('빵마감')) + '</hp:tr>' +
    '<hp:tr>' + cell(2, 0, para('활용 기술')) + cell(2, 1, para('Flutter, Firebase, 카카오맵 API를 씁니다.')) + '</hp:tr></hp:tbl>';
  const file = path.join(root, '빵마감.hwpx');
  await fs.writeFile(file, fromParts(makeParts(section(para('빵마감 예비창업패키지 사업계획서') + '<hp:p id="0"><hp:run><hp:t></hp:t>' + tbl + '</hp:run></hp:p>' + para('1. 문제 인식') + para('저녁마다 빵이 남습니다.')))));
  const r = P.aboutFromRead(await readFile(file));
  assert.deepEqual(r.about, { work: '동네 빵집의 남은 빵을 저녁에 반값으로 잇는 앱입니다.', make: '빵마감', tools: 'Flutter, Firebase, 카카오맵 API' });
  assert.deepEqual(r.from, { work: { kind: 'label', label: '아이템 개요' }, make: { kind: 'label', label: '제품·서비스명' }, tools: { kind: 'label', label: '활용 기술' } });
});

test('표 행(PDF 탭 · 마크다운 「|」), DOCX 표 안 문단, 「이름: 값」 줄', () => {
  const pdf = P.aboutFromRead(readOf([{ text: '아이템 개요\t반려견 산책을 이웃과 나눕니다.', inTable: true }, { text: '판매 상품\t\t산책 한 번 9,000원 이용권', inTable: true }]));
  assert.equal(pdf.about.work, '반려견 산책을 이웃과 나눕니다.');
  assert.equal(pdf.about.make, '산책 한 번 9,000원 이용권', 'PDF 표 행의 빈 칸(탭 둘)은 건너뛴다');
  const md = P.aboutFromRead(readOf(['| 구분 | 내용 |', '| --- | --- |', '| 아이템 개요 | 반려견 산책을 이웃과 나눕니다. |', '| 개발 환경 | React Native, Supabase |']));
  assert.equal(md.about.work, '반려견 산책을 이웃과 나눕니다.'); assert.equal(md.about.tools, 'React, Supabase');
  const docx = P.aboutFromRead(readOf([{ text: '아이템 개요', inTable: true }, { text: '반려견 산책을 이웃과 나눕니다.', inTable: true }, { text: '판매 상품', inTable: true }, { text: '산책 이용권', inTable: true }]));
  assert.deepEqual([docx.about.work, docx.about.make], ['반려견 산책을 이웃과 나눕니다.', '산책 이용권']);
  const inline = P.aboutFromRead(readOf(['아이템명: 산책친구', '사업 개요 : 반려견 산책을 이웃과 나눕니다.']));
  assert.deepEqual([inline.about.work, inline.about.make, inline.from.make.label], ['반려견 산책을 이웃과 나눕니다.', '산책친구', '아이템명']);
});

test('서식 안내 · 머리말 · 꼬리말 · 차례는 손님의 글이 아니다. 못 찾은 칸은 지어내지 않는다', () => {
  const r = P.aboutFromRead(readOf([
    { text: '2026년 예비창업패키지', role: 'header' },
    { text: '아이템 개요 ........ 3', toc: true },
    '## 1. 아이템 개요', '※ 아이템의 핵심 내용을 3줄 이내로 기재해 주시기 바랍니다.', '(예시) 인공지능 기반 반려동물 건강 관리 서비스',
    '## 2. 문제 인식', '산책을 못 시키는 보호자가 많습니다.',
    { text: '쪽 1 / 12', role: 'footer' },
  ]));
  assert.deepEqual(r.about, { work: '', make: '', tools: '' });
  assert.deepEqual(r.from, { work: null, make: null, tools: null });
});

test('제목 줄과 본문: 큰 제목 바로 아래 작은 제목이면 그 아래 글, 상호 문장이 「사업 내용」보다 앞서고 밀린 글은 만드는 것이 된다', () => {
  const r = P.aboutFromRead(readOf(['# 산책친구 사업계획서', '## Ⅱ. 사업 내용', '### 1. 서비스 흐름', '보호자가 앱에서 시간을 고르면 이웃 산책 친구가 옵니다. 산책 뒤 사진을 보냅니다.',
    '## Ⅲ. 문제 인식', '산책친구는 바쁜 보호자 대신 이웃이 반려견을 산책시키는 서비스입니다.', '## 팀', '개발자 2명이 예약 앱을 만듭니다.']));
  assert.equal(r.about.work, '산책친구는 바쁜 보호자 대신 이웃이 반려견을 산책시키는 서비스입니다.');
  assert.deepEqual(r.from.work, { kind: 'body' });
  assert.equal(r.about.make, '보호자가 앱에서 시간을 고르면 이웃 산책 친구가 옵니다. 산책 뒤 사진을 보냅니다.');
  assert.equal(r.from.make.label, '사업 내용');
  // 팀 문장의 「만듭니다」는 우리가 파는 것이 아니다
  assert.ok(!r.about.make.includes('개발자'));
});

test('남겨 둔 지어낸 계획서들: 상호 문장과 상품 칸을 고른다(사업계획서 기능의 엉망 계획서 표본)', async () => {
  const dir = path.join(__dirname, 'fixtures', 'bizplan-messy');
  const got = {};
  for (const f of ['농기계나눔.md', '동네수리.md', '반찬구독.md', '방문돌봄_긴글.md']) got[f] = P.aboutFromRead(await readFile(path.join(dir, f))).about;
  assert.equal(got['농기계나눔.md'].work, '논두렁나눔은 쉬는 농기계를 이웃 농가에 잇습니다.');
  assert.equal(got['반찬구독.md'].work, '달빛찬방은 남기지 않는 반찬을 만듭니다.');
  assert.ok(got['반찬구독.md'].make.startsWith('매주 화요일 새벽에 반찬 6종을'));
  assert.equal(got['방문돌봄_긴글.md'].work, '꼬리마실은 집을 비우는 보호자에게 믿을 수 있는 이웃 돌봄이를 보냅니다.');
  for (const a of Object.values(got)) for (const v of Object.values(a)) assert.ok(v.length <= 180, '칸 글은 180자 안');
  // 그래놀라 예시(사업계획서 결과 화면 표본): 상호와 비즈니스 모델
  const v = require('./fixtures/solio-bizplan-result-v1.json');
  const g = P.aboutFromRead((v.view || v).read);
  assert.deepEqual(g.about, { work: '아침 그래놀라', make: '한 봉지 9,800원에 팝니다. 재료와 포장에 한 봉지 4,100원이 듭니다.', tools: '' });
  assert.deepEqual(g.from.work, { kind: 'title' });
});

/* ── 읽는 곳: 원클릭과 사무실 기획부, 가장 새 판, 깨진 파일, 되읽기 ── */
async function place() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'oss-plan-')); roots.push(root);
  const userData = path.join(root, 'ud');
  const store = createFeatureStore(userData);
  const member = 'm7654321', dept = { id: 'dev001' };
  const put = async (where, id, lines, extra = {}) => {
    const dir = where === 'oneclick' ? path.join(userData, 'Solio', 'Office', member, 'features', 'bizplan', 'oneclick', 'reads')
      : path.join(userData, 'Office', member, 'features', 'bizplan', where, 'reads');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, id + '.json');
    await fs.writeFile(file, typeof lines === 'string' ? lines : JSON.stringify({ id, at: 1, status: 'ok', plan: { name: '계획.hwpx', path: 'C:/x/계획.hwpx' }, ...readOf(lines), ...extra }));
    return file;
  };
  return { store, member, dept, io: fs, put, ctx: { store, member, dept, io: fs } };
}
const RID = (stamp, n) => stamp + '-5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c' + String(n).padStart(4, '0');

test('읽는 곳: 원클릭과 사무실 기획부 가운데 가장 새로 읽은 판, 다른 부서 이름은 거른다', async () => {
  const p = await place();
  assert.equal((await P.planFor(p.ctx)).state, 'none');
  await p.put('oneclick', RID('20261201T010000Z', 1), ['아이템 개요: 옛 판 글입니다.']);
  await p.put('plan01', RID('20261202T010000Z', 2), ['아이템 개요: 새 판 글입니다.']);
  await p.put('..', RID('20261209T010000Z', 3), ['아이템 개요: 거를 글입니다.']).catch(() => {});
  const r = await P.planFor(p.ctx);
  assert.deepEqual([r.state, r.readId, r.place, r.about.work], ['ok', RID('20261202T010000Z', 2), 'office', '새 판 글입니다.']);
  assert.equal(r.name, '계획.hwpx');
  // 손님이 본 판을 id로 다시 찾는다
  assert.equal((await P.planById({ ...p.ctx, id: RID('20261201T010000Z', 1) })).about.work, '옛 판 글입니다.');
  assert.equal(await P.planById({ ...p.ctx, id: '../../etc' }), null);
  assert.equal(await P.planById({ ...p.ctx, id: RID('20261201T010000Z', 9) }), null);
});

test('읽는 곳: 이름과 id가 어긋난 파일 · 깨진 파일은 건너뛰고, 모두 못 열면 failed. 같은 파일은 다시 뽑지 않는다', async () => {
  const p = await place();
  await p.put('oneclick', RID('20261203T010000Z', 1), '{깨짐');
  assert.equal((await P.planFor(p.ctx)).state, 'failed');
  await p.put('oneclick', RID('20261204T010000Z', 2), ['아이템 개요: 남의 id'], { id: RID('20261204T010000Z', 7) });
  assert.equal((await P.planFor(p.ctx)).state, 'failed');
  const ok = await p.put('oneclick', RID('20261201T010000Z', 3), ['아이템 개요: 앞 판 글입니다.']);
  assert.equal((await P.planFor(p.ctx)).about.work, '앞 판 글입니다.', '깨진 새 판 뒤의 읽을 수 있는 판');
  // 되읽기: 크기와 시각이 같으면 파일을 다시 열지 않는다
  let reads = 0;
  const store = { ...p.store, readJson: (...a) => { reads++; return p.store.readJson(...a); } };
  P._cache.clear();
  await P.planFor({ ...p.ctx, store }); const first = reads;
  await P.planFor({ ...p.ctx, store });
  assert.ok(first >= 1); assert.equal(reads - first, 1, 'JSON이 깨진 파일만 다시 열고, 뽑은 판과 id가 어긋난 판은 다시 열지 않는다');
  await fs.writeFile(ok, JSON.stringify({ id: RID('20261201T010000Z', 3), at: 1, status: 'ok', plan: { name: '계획.hwpx' }, ...readOf(['아이템 개요: 고친 판 글이 조금 더 깁니다.']) }));
  assert.equal((await P.planFor({ ...p.ctx, store })).about.work, '고친 판 글이 조금 더 깁니다.');
});

test('표준 양식의 「명 칭 | 값 | 범 주 | 값」 한 행에서는 바로 옆 칸만 값이고, 채우지 않은 양식의 「예시 1 :」은 쓰지 않는다(Fable F1)', () => {
  const cell = (text, col, row = 0) => ({ text, inTable: true, cell: { table: 0, row, col } });
  const hwpx = P.aboutFromRead(readOf([cell('명 칭', 0), cell('스마트 화분', 1), cell('범 주', 2), cell('생활가전', 3)]));
  assert.equal(hwpx.about.make, '스마트 화분');
  const tab = P.aboutFromRead(readOf([{ text: '명 칭\t스마트 화분\t범 주\t생활가전', inTable: true }]));
  assert.equal(tab.about.make, '스마트 화분');
  const md = P.aboutFromRead(readOf(['| 명 칭 | 스마트 화분 | 범 주 | 생활가전 |']));
  assert.equal(md.about.make, '스마트 화분');
  const blank = P.aboutFromRead(readOf([cell('명 칭', 0), cell('예시 1 : 게토레이', 1), cell('범 주', 2), cell('예시 1 : 식품', 3)]));
  assert.equal(blank.about.make, '', '양식의 예시는 손님의 글이 아니다');
});

test('PDF 행의 다음 칸 이름 앞에서 값을 읽고 빈 칸과 양식 예시는 비워 둔다', () => {
  const row = text => P.aboutFromRead(readOf([{ text, inTable: true }]));
  assert.equal(row('아이템명\t\t스마트 화분\t범 주').about.make, '스마트 화분');
  assert.equal(row('아이템명\t\t스마트 화분\t활용 도구\t\t').about.make, '스마트 화분');
  assert.equal(row('아이템명\t\t범 주\t\t생활가전').about.make, '');
  assert.equal(row('아이템명\t\t활용 도구\t\t노션').about.make, '');
  // 하나 남은 글칸 뒤가 또 비었으면 그 글칸이 값인지, 값을 비운 다른 칸 이름인지 알 수 없다
  assert.equal(row('아이템명\t\t팀 구성\t\t범 주\t생활가전').about.make, '');
  assert.equal(row('아이템명\t\t예시 1 : 스마트 화분\t범 주\t\t생활가전').about.make, '');
  const tools = row('활용 도구\t\tFigma\t\t엑셀\t비 고\t\t노션');
  assert.equal(tools.about.tools, 'Figma, 엑셀');
  assert.deepEqual(tools.from.tools, { kind: 'label', label: '활용 도구' });
  assert.equal(row('활용 도구\tFigma\t\t엑셀\t비 고\t\t노션').about.tools, 'Figma, 엑셀');
  assert.equal(row('| 활용 도구 | Figma |  | 엑셀 | 비 고 | 노션 |').about.tools, 'Figma');
});

test('한글 도구 이름은 다른 낱말 안에서 잡지 않고, 본문에서는 판매처 이름을 도구로 세지 않는다(Fable F2)', () => {
  assert.deepEqual(P.toolNames('엑셀러레이터 프로그램과 이노션의 커뮤니티 운영을 봤습니다.'), []);
  assert.deepEqual(P.toolNames('엑셀로 장부를 쓰고 노션에서 일정을 봅니다. 엑셀파일도 씁니다.'), ['엑셀', '노션']);
  const body = P.aboutFromRead(readOf(['# 꽃마중 사업계획서', '## 시장 분석', '쿠팡과 견주면 배송이 느립니다.', '주문 장부는 엑셀로 씁니다.']));
  assert.equal(body.about.tools, '엑셀', '경쟁사로 나온 쿠팡은 도구가 아니다');
  const label = P.aboutFromRead(readOf(['| 활용 도구 | 쿠팡 판매자센터, 엑셀 |']));
  assert.equal(label.about.tools, '쿠팡, 엑셀', '도구 칸에 적은 판매처는 도구다');
});

test('탭 · 마크다운 표의 빈 양식은 옆 칸 이름을 값으로 쓰지 않고, 여러 칸에 나눈 도구는 다 모으며, 붙여 쓴 한글 도구 이름도 잡는다(다시 검수 1 · 2 · 3)', () => {
  assert.equal(P.aboutFromRead(readOf(['| 명 칭 | 예시 1 : 게토레이 | 범 주 | 예시 1 : 식품 |'])).about.make, '');
  assert.equal(P.aboutFromRead(readOf([{ text: '명 칭\t예시 1 : 게토레이\t범 주\t예시 1 : 식품', inTable: true }])).about.make, '');
  assert.equal(P.aboutFromRead(readOf([{ text: '명 칭\t\t범 주\t생활가전', inTable: true }])).about.make, '');
  assert.equal(P.aboutFromRead(readOf(['| 명 칭 |  | 범 주 | 생활가전 |'])).about.make, '');
  assert.equal(P.aboutFromRead(readOf(['| 활용 도구 | Figma | 엑셀 | 노션 |'])).about.tools, 'Figma, 엑셀, 노션');
  const cell = (text, col) => ({ text, inTable: true, cell: { table: 0, row: 0, col } });
  assert.equal(P.aboutFromRead(readOf([cell('활용 도구', 0), cell('Figma', 1), cell('엑셀', 2)])).about.tools, 'Figma, 엑셀');
  assert.equal(P.aboutFromRead(readOf([cell('명 칭', 0), cell('범 주', 2), cell('생활가전', 3)])).about.make, '', '칸 자리 꼴도 옆 칸이 비었으면 비운다');
  assert.deepEqual(P.toolNames('엑셀보다 빠르게, 네이버스마트스토어와 인스타그램마케팅, 유튜브쇼츠로 알립니다.'), ['엑셀', '스마트스토어', '인스타그램', '유튜브']);
  assert.deepEqual(P.toolNames('캔바스 가방과 슬랙스를 팝니다.'), []);
});

test('표의 값 칸이 비면 옆 칸을 쓰지 않고, 도구는 도구 이름이 든 칸까지만 잇고, 짧은 도구 이름은 다른 낱말 안에서 잡지 않는다(셋째 검수 1 · 2 · 3)', () => {
  const r = lines => P.aboutFromRead(readOf(lines)).about;
  assert.equal(r(['| 활용 도구 | 자체 제작 금형 | 비 고 | 없음 |']).tools, '자체 제작 금형');
  assert.equal(r(['| 명 칭 |  | 창업아이템 범주 | 식품 |']).make, '');
  assert.equal(r([{ text: '아이템명\t\t팀 구성\t대표 1명', inTable: true }]).make, '', 'PDF 행도 뒤에 글 칸이 둘 이상이면 옆 칸 이름이다');
  assert.equal(r([{ text: '판매 상품\t\t산책 한 번 9,000원 이용권', inTable: true }]).make, '산책 한 번 9,000원 이용권', '뒤에 글 칸이 하나뿐이면 탭이 겹친 빈 칸이다');
  const label = P.aboutFromRead(readOf(['| 활용 도구 |  | 주요 경쟁사 | 쿠팡, 노션 |']));
  assert.notDeepEqual(label.from.tools, { kind: 'label', label: '활용 도구' }, '빈 도구 칸을 옆 칸의 글로 채우지 않는다');
  assert.deepEqual(P.toolNames('내년에 엑셀레이터 투자를 받고 엑셀런트 모노션 피그마리온 서포트원 인스타일 매장과 견줍니다.'), []);
  assert.deepEqual(P.toolNames('인스타로 알리고 피그마로 그리고 포트원으로 받습니다.'), ['인스타그램', '피그마', '포트원']);
});
