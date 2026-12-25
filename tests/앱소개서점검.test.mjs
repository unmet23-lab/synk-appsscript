// 앱 소개서 점검(tools/앱소개서점검.mjs, 2026-12-19). 네트워크 없이 판정과 기록만 본다.
// CI 희소 체크아웃은 PDF를 받지 않고 판 · 결정 · 트랙은 기록 전용이라, 저장소의 PDF와 기록은 열지 않는다.
// 기록이 필요한 시험은 임시 폴더에 가짜 판과 결정 표를 만든다. 저장소 시험은 원고 HTML과 감시 목록만 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  설정읽기, 쪽나누기, 문장들, 약속자리, 맡지않은줄, 판읽기, 결정행들, 신호판정, 판정, 점검, 라이브받기, 쪽말, 기본설정파일, 표지, 소개서표지,
} from '../tools/앱소개서점검.mjs';

const 뿌리 = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const 날 = (d, 시 = '09:00') => Date.parse(`${d}T${시}:00+09:00`);
const 임시 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), '앱소개서점검-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 쓰기 = (뿌, 상대, 글) => { const f = path.join(뿌, 상대); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); return f; };

const 원고 = (...쪽) => `<!doctype html><html><head><style>.sl{color:#000} /* 출시 예정 */</style><script>const a = '출시 예정 컴백 준비';</script></head><body>
${쪽.map((글, i) => `<section class="sl${i ? '' : ' cover'}"><h2>${글[0]}</h2>${글.slice(1).map((s) => `<p>${s}</p>`).join('')}</section>`).join('\n')}
</body></html>`;
const 기본원고 = 원고(
  ['SYNK LEVEL', '내 4급까지 함께 갑니다.'],
  ['<span class="b">출시 예정</span> 짧은 모의 대신 달마다 한 번 <b>35분 점검</b>을 합니다. 지금은 매일 수업을 합니다.', '<span class="b">출시 예정</span> 「컴백 준비」가 할 일을 정해 줍니다.'],
  ['<!-- 출시 예정 숨은 글 -->출시 예정인 것', '달마다 하는 점검과 「컴백 준비」는 출시 예정입니다.', '나머지는 2027년 2월 정식 출시 때 열립니다.'],
);
const 설정 = {
  부터: '2026-12-19',
  소개서: [
    { id: 'level', 이름: 'SYNK LEVEL', 원고: 'docs/발표물/_src_앱소개서_LEVEL_16x9.html', pdf: 'docs/발표물/앱소개서_LEVEL_16x9.pdf', 홈: 'experiences/synk-home-v2/public/apps/synk-level.pdf', 주소: 'https://synk.im/apps/synk-level.pdf', 허용: ['출시 예정인 것'] },
    { id: 'path', 이름: 'SYNK PATH', 원고: 'docs/발표물/_src_앱소개서_PATH_16x9.html', pdf: 'docs/발표물/앱소개서_PATH_16x9.pdf' },
  ],
  약속: [
    { id: 'level-monthly-check', 무엇: 'SYNK LEVEL 달마다 하는 35분 점검', 소개서: ['level'], 글: ['35분 점검', '달마다 하는 점검'],
      신호: [{ 장찾기: ['SYNK LEVEL|-level-', '35분 점검|달마다.{0,6}점검'] }, { 결정찾기: ['SYNK LEVEL', '35분 점검|달마다.{0,6}점검'] }] },
    { id: 'level-comeback', 무엇: 'SYNK LEVEL 「컴백 준비」', 소개서: ['level'], 글: ['컴백 준비'], 신호: [{ 장: '261230-LIFE-level-comeback' }] },
    { id: 'launch', 무엇: '2027년 2월 정식 출시', 소개서: ['level', 'path'], 글: ['2027년 2월', '사전예약'], 신호: [{ 날: '2027-02-01' }] },
    { id: 'solio', 무엇: '솔리오 정식 출시', 소개서: [], 비공개: '비공개 자리의 인계.md', 신호: [{ 날: '2027-02-01' }] },
  ],
};
const 원고들 = () => ({ level: 쪽나누기(기본원고), path: 쪽나누기(원고(['SYNK PATH'], ['지금 무료로 쓸 수 있고, 2027년 2월에 정식 출시합니다.'])) });
const 장 = (id, 제목, 상태, 적음 = []) => ({ id, 제목, 상태, 적음 });

test('쪽은 class에 sl이 있는 칸으로 세고, style · script · 주석은 읽지 않으며, 문장은 「다.」와 「요.」 뒤에서 나눈다', () => {
  const 쪽들 = 쪽나누기(기본원고);
  assert.equal(쪽들.length, 3);
  assert.deepEqual(쪽들[1].문장, ['출시 예정 짧은 모의 대신 달마다 한 번 35분 점검 을 합니다.', '지금은 매일 수업을 합니다.', '출시 예정 「컴백 준비」가 할 일을 정해 줍니다.']);
  assert.ok(!쪽들.flatMap((x) => x.문장).some((s) => /숨은 글|const a/.test(s)));
  // div 쪽도 센다. sl이 class 낱말로 있어야 하고 slide · sl-x는 쪽이 아니다.
  const div = 쪽나누기('<div class="sl d p01">가</div><div class="slide">나</div><div class="sl-x">다</div><div class="x sl">라</div>');
  assert.deepEqual(div.map((x) => x.쪽), [1, 2]);
  assert.deepEqual(div[0].문장, ['가', '나', '다']);
  assert.deepEqual(쪽나누기('<p>쪽 칸 없음</p>'), []);
  assert.deepEqual(쪽나누기('<div data-class="sl">가</div><section id="a" class="sl">나</section>').map((x) => x.문장), [['나']], 'data-class는 class가 아니다');
  assert.deepEqual(문장들('<p>A&amp;B&nbsp;출시 예정입니다.다음 문장이에요. 끝!</p>'), ['A&B 출시 예정입니다.', '다음 문장이에요.', '끝!']);
});

test('약속 줄은 표지와 약속 낱말이 한 문장에 함께 있는 줄이고, 띄어쓰기는 가리지 않으며, 허용은 머리글 통째로만 받는다', () => {
  const 쪽들 = 쪽나누기(기본원고);
  assert.deepEqual(약속자리(쪽들, ['35분점검', '달마다 하는 점검']).map((x) => x.쪽), [2, 3]);
  assert.deepEqual(약속자리(쪽들, ['컴백 준비']).map((x) => x.쪽), [2, 3]);
  assert.deepEqual(약속자리(쪽들, ['매일 수업']), [], '표지가 없는 문장은 약속 줄이 아니다');
  const 낱말 = ['35분 점검', '달마다 하는 점검', '컴백 준비', '2027년 2월'];
  assert.deepEqual(맡지않은줄(쪽들, 낱말, ['출시 예정인 것']), []);
  assert.deepEqual(맡지않은줄(쪽들, 낱말).map((x) => x.문장), ['출시 예정인 것']);
  assert.deepEqual(맡지않은줄(쪽들, ['컴백 준비', '2027년 2월'], ['출시 예정']).map((x) => x.쪽), [2, 3], '허용은 낱말을 품은 문장까지 넓히지 않는다');
  const 머리 = 쪽나누기('<section class="sl"><p>SYNK HANGUL 365 일정과 사전예약 14 / 15</p><p>사전예약</p></section>');
  assert.deepEqual(맡지않은줄(머리, [], ['SYNK HANGUL 365 일정과 사전예약', '사전예약']), [], '끝의 쪽 번호는 빼고 견준다');
  assert.equal(쪽말([12, 9, 9]), '9쪽과 12쪽');
  assert.equal(쪽말([3, 14, 8]), '3쪽, 8쪽, 14쪽');
  assert.equal(쪽말([14]), '14쪽');
});

test('한국어가 아닌 판: 소개서에 적은 그 말의 표지를 기본 표지에 더해 찾고, 약속 낱말과 허용은 대소문자를 가리지 않는다(12-19 몽골어 판 대비)', () => {
  const mn = { id: 'hangul-365-mn', 표지: 'удахгүй нээгдэнэ|урьдчилсан бүртгэл' };
  const 쪽들 = 쪽나누기(원고(
    ['SYNK HANGUL 365'],
    ['Апп доторх жишиг шалгалт удахгүй нээгдэнэ.', 'Урьдчилсан бүртгэл үнэгүй.', 'Одоо вэбээс үнэгүй бодно.'],
    ['한글 「사전예약」 단추는 그대로 둡니다.'],
  ));
  const 표 = 소개서표지(mn);
  assert.deepEqual(약속자리(쪽들, ['жишиг шалгалт']), [], '기본 표지만으로는 몽골어 줄을 보지 못한다');
  assert.deepEqual(약속자리(쪽들, ['Жишиг Шалгалт'], 표).map((x) => x.쪽), [2], '키릴 문자도 대소문자와 띄어쓰기를 가리지 않는다');
  assert.deepEqual(약속자리(쪽들, ['사전예약'], 표).map((x) => x.쪽), [3], '기본 표지도 그대로 찾는다');
  assert.deepEqual(맡지않은줄(쪽들, ['жишиг шалгалт', '사전예약'], [], 표).map((x) => x.문장), ['Урьдчилсан бүртгэл үнэгүй.']);
  assert.deepEqual(맡지않은줄(쪽들, ['жишиг шалгалт', '사전예약'], ['урьдчилсан бүртгэл ҮНЭГҮЙ.'], 표), [], '허용도 대소문자를 가리지 않는다');
  assert.equal(소개서표지({ id: 'level' }), 표지, '표지를 적지 않은 소개서는 기본 표지 그대로');
  // 판정도 그 소개서의 표지로 쪽을 찾는다
  const 설 = { 부터: '2026-12-19', 소개서: [{ id: 'hangul-365-mn', 이름: 'SYNK HANGUL 365 몽골어 판', 원고: 'docs/발표물/_src_앱소개서_HANGUL365_mn_16x9.html', pdf: 'docs/발표물/앱소개서_HANGUL365_mn_16x9.pdf', 표지: mn.표지 }],
    약속: [{ id: 'mock', 무엇: 'SYNK HANGUL 365 앱 안 모의시험', 소개서: ['hangul-365-mn'], 글: ['жишиг шалгалт'], 신호: [{ 날: '2027-01-01' }] }] };
  const r = 판정({ 설정: 설, 원고들: { 'hangul-365-mn': 쪽들 }, 지금: 날('2027-01-02') });
  assert.equal(r.이벤트들[0]?.title, 'SYNK HANGUL 365 몽골어 판 소개서 2쪽을 고칠 때예요');
});

test('신호: 장은 반영됨과 닫음, 제목 찾기는 띄어쓰기 없이, 조사 장은 빼고, 판 밖 보류 장은 부터 뒤 「공개함」 적음만 받는다', () => {
  const 약속 = 설정.약속[0];
  const 판정하기 = (판, 결정 = []) => 신호판정(약속, { 판, 결정, 오늘: '2026-12-25', 부터: '2026-12-19' });
  assert.equal(판정하기([장('261220-LIFE-level-monthly', 'SYNK LEVEL 달마다 35분점검을 앱에 짓는다', '만드는중')]), null);
  assert.match(판정하기([장('261220-LIFE-level-monthly', 'SYNK LEVEL 달마다 35분점검을 앱에 짓는다', '반영됨')]).근거, /판 「SYNK LEVEL 달마다 35분점검을 앱에 짓는다」 반영됨/);
  assert.equal(판정하기([장('261220-LIFE-x', 'SYNK LEVEL 35 분 점검 앱', '닫음')]).종류, '장');
  assert.equal(판정하기([장('261220-LIFE-level-monthly', 'SYNK LEVEL 달마다 점검 수요 조사', '반영됨')]), null, '조사 장은 기능이 열린 것이 아니다');
  assert.equal(판정하기([장('261220-LIFE-other', 'SYNK HANGUL 달마다 점검', '반영됨')]), null, '모든 찾기 낱말이 맞아야 한다');
  // 판 밖에서 만들어 보류에 머문 장
  const 보류 = (적음) => 판정하기([장('261220-LIFE-level-monthly', 'SYNK LEVEL 달마다 35분 점검', '보류', 적음)]);
  assert.match(보류([{ 날: '2026-12-21', 글: '만들어 공개함: master abc1234(완료 조건 1~4)' }]).근거, /12월 21일 적음 「만들어 공개함: master abc1234/);
  assert.equal(보류([{ 날: '2026-12-18', 글: '만들어 공개함: master abc1234' }]), null, '부터 전의 적음은 보지 않는다');
  assert.equal(보류([{ 날: '2026-12-21', 글: '첫 화면 시안을 만들었다. 공개 전에 고칠 것 둘' }]), null);
  assert.equal(보류([{ 날: '2026-12-21', 글: '공개했다가 되돌림: 점수 칸이 깨짐' }]), null);
  assert.equal(보류([{ 날: '2026-12-21', 글: '별도조회 추천 기록: 공개함 꼴 예시' }]).종류, '장', '공개함이 있으면 받는다(거짓 신호는 찾기 낱말을 좁혀 끈다)');
  assert.equal(보류([{ 날: '2026-12-26', 글: '만들어 공개함: master abc1234' }]), null, '오늘 뒤 날짜의 적음은 보지 않는다');
  assert.equal(판정하기([], [{ 날: '2026-12-26', 제목: 'SYNK LEVEL 달마다 35분 점검 공개' }]), null, '오늘 뒤 날짜의 결정은 보지 않는다');
  // 결정 행
  assert.match(판정하기([], [{ 날: '2026-12-22', 제목: 'SYNK LEVEL 달마다 35분 점검 공개' }]).근거, /결정 12월 22일 「SYNK LEVEL 달마다 35분 점검 공개」/);
  for (const 제목 of ['SYNK LEVEL 달마다 35분 점검 설계 확정', 'SYNK LEVEL 달마다 35분 점검 공개 일정', 'SYNK LEVEL 달마다 점검을 공개 전에 고친다', 'SYNK LEVEL 달마다 점검 시안 2안']) {
    assert.equal(판정하기([], [{ 날: '2026-12-22', 제목 }]), null, 제목);
  }
  // 장 id와 날
  const 컴백 = 설정.약속[1];
  assert.equal(신호판정(컴백, { 판: [장('261230-LIFE-level-comeback', '아무 제목', '반영됨')], 오늘: '2026-12-31' }).종류, '장');
  assert.equal(신호판정(컴백, { 판: [장('261230-LIFE-level-comeback', '아무 제목', '검수중')], 오늘: '2026-12-31' }), null);
  assert.equal(신호판정(설정.약속[2], { 오늘: '2027-01-31' }), null);
  assert.deepEqual(신호판정(설정.약속[2], { 오늘: '2027-02-01' }), { 종류: '날', 날: '2027-02-01', 근거: '2027년 2월 1일' });
});

test('판정: 신호가 오고 약속 줄이 남은 소개서만 제목에 쪽까지 싣고, 줄이 없거나 끝을 적었거나 신호가 없으면 조용하다', () => {
  const 판 = [장('261220-LIFE-level-monthly', 'SYNK LEVEL 달마다 35분 점검', '반영됨')];
  const r = 판정({ 설정, 원고들: 원고들(), 판, 지금: 날('2026-12-25') });
  assert.deepEqual(r.이벤트들.map((e) => e.id), ['app-intro-promise-level-monthly-check']);
  const e = r.이벤트들[0];
  assert.equal(e.kind, 'app_intro');
  assert.equal(e.title, 'SYNK LEVEL 소개서 2쪽과 3쪽을 고칠 때예요');
  assert.match(e.detail, /^SYNK LEVEL 달마다 하는 35분 점검이 열렸다는 신호가 있어요\(판 「SYNK LEVEL 달마다 35분 점검」 반영됨\)\. 출시 예정 줄을/);
  assert.match(e.detail, /감시 목록\(docs\/발표물\/앱소개서_감시\.json\)의 이 약속도 고쳐 주세요/);
  assert.doesNotMatch(`${e.title}${e.detail}`, /[·—]/, '알림 글에 가운뎃점과 줄표를 쓰지 않는다');
  // 약속 줄을 이미 고쳤으면 조용하다
  const 고친 = { ...원고들(), level: 쪽나누기(원고(['SYNK LEVEL'], ['달마다 한 번 35분 점검을 합니다.'], ['「컴백 준비」는 출시 예정입니다.'])) };
  assert.deepEqual(판정({ 설정, 원고들: 고친, 판, 지금: 날('2026-12-25') }).이벤트들, []);
  // 끝을 적은 약속은 신호가 와도 보지 않는다(한 문장에 두 약속이 있으면 하나만 고쳐도 줄이 남는다)
  const 끝설정 = { ...설정, 약속: 설정.약속.map((p) => (p.id === 'level-monthly-check' ? { ...p, 끝: '2026-12-26 abc1234' } : p)) };
  const 끝 = 판정({ 설정: 끝설정, 원고들: 원고들(), 판, 지금: 날('2026-12-25') });
  assert.deepEqual(끝.이벤트들, []);
  assert.ok(끝.줄들.includes('약속 level-monthly-check: 끝(2026-12-26 abc1234)'));
  assert.deepEqual(판정({ 설정, 원고들: 원고들(), 지금: 날('2026-12-25') }).이벤트들, []);
});

test('판정: 날이 오면 여러 권은 권 수와 쪽을 제목에, 비공개 소개서는 자리만 싣고, 원고를 못 읽으면 바로 싣는다', () => {
  const r = 판정({ 설정, 원고들: 원고들(), 지금: 날('2027-02-01', '08:59') });
  const 출시 = r.이벤트들.find((e) => e.id === 'app-intro-promise-launch');
  assert.equal(출시.title, '소개서 두 권을 고칠 때예요: SYNK LEVEL(3쪽), SYNK PATH(2쪽)');
  assert.match(출시.detail, /^2027년 2월 1일이 됐어요\(2027년 2월 정식 출시\)\. 출시했다면 출시 예정 줄을 지금에 맞게, 미뤘다면 날짜를 고쳐 주세요\./);
  const 솔리오 = r.이벤트들.find((e) => e.id === 'app-intro-promise-solio');
  assert.equal(솔리오.title, '솔리오 소개서를 고칠 때예요');
  assert.match(솔리오.detail, /비공개 자리의 인계\.md대로 다시 굽고/);
  assert.equal(판정({ 설정, 원고들: 원고들(), 지금: 날('2027-01-31', '23:59') }).이벤트들.length, 0, '한국 날짜로 센다');
  const 못읽음 = 판정({ 설정, 원고들: { level: null, path: [] }, 지금: 날('2026-12-25') });
  assert.deepEqual(못읽음.이벤트들.map((e) => e.id), ['app-intro-source-missing']);
  assert.match(못읽음.이벤트들[0].detail, /_src_앱소개서_LEVEL_16x9\.html, docs\/발표물\/_src_앱소개서_PATH_16x9\.html를 읽지 못했거나 쪽 칸/);
});

test('세 사본: 다름과 못 읽음은 처음 본 날을 적고 둘째 날부터, 파일 없음 · PDF 아님 · 넘김은 바로 싣고, 고쳐지면 기록을 지운다', () => {
  const 같음 = { 저장소: 'aaa', 홈: 'aaa', 라이브: { ok: true, sha: 'aaa' } };
  const 빈 = { ...원고들() };
  const 한날 = (사본, 상태, d) => 판정({ 설정, 원고들: 빈, 사본: { level: 사본 }, 상태, 지금: 날(d) });
  assert.deepEqual(한날(같음, {}, '2026-12-25').이벤트들, []);
  const 첫날 = 한날({ ...같음, 라이브: { ok: true, sha: 'bbb' } }, {}, '2026-12-25');
  assert.deepEqual(첫날.이벤트들, []);
  assert.deepEqual(첫날.새상태, { 처음: { '다름:level:라이브': '2026-12-25' } });
  const 둘째 = 한날({ ...같음, 라이브: { ok: true, sha: 'bbb' } }, 첫날.새상태, '2026-12-26');
  assert.deepEqual(둘째.이벤트들.map((e) => e.id), ['app-intro-copies']);
  assert.match(둘째.이벤트들[0].detail, /^SYNK LEVEL synk\.im 파일이 홈 사본과 달라요\(12월 25일부터\)\. 세 사본/);
  assert.deepEqual(한날(같음, 둘째.새상태, '2026-12-27').새상태, { 처음: {} }, '같아지면 기록을 지운다');
  const 홈다름 = 한날({ 저장소: 'aaa', 홈: 'ccc', 라이브: { ok: true, sha: 'ccc' } }, { 처음: { '다름:level:홈': '2026-12-20' } }, '2026-12-25');
  assert.match(홈다름.이벤트들[0].detail, /SYNK LEVEL 홈 사본이 저장소 판과 달라요\(12월 20일부터\)/);
  for (const 까닭 of ['HTTP_404', 'HTTP_410', 'NOT_PDF', 'REDIRECTED']) {
    const r = 한날({ ...같음, 라이브: { ok: false, 까닭 } }, {}, '2026-12-25');
    assert.match(r.이벤트들[0]?.detail || '', new RegExp(`SYNK LEVEL synk\\.im 파일을 받을 수 없어요\\(${까닭}\\)`), 까닭);
  }
  assert.match(한날({ ...같음, 저장소: null }, {}, '2026-12-25').이벤트들[0].detail, /SYNK LEVEL 저장소 판이 없어요\(docs\/발표물\/앱소개서_LEVEL_16x9\.pdf\)/);
  const 못읽음첫날 = 한날({ ...같음, 라이브: { ok: false, 까닭: 'ETIMEDOUT' } }, {}, '2026-12-25');
  assert.deepEqual(못읽음첫날.이벤트들, []);
  const 못읽음둘째 = 한날({ ...같음, 라이브: { ok: false, 까닭: 'HTTP_503' } }, 못읽음첫날.새상태, '2026-12-26');
  assert.deepEqual(못읽음둘째.이벤트들.map((e) => e.id), ['app-intro-live-unreadable']);
  assert.match(못읽음둘째.이벤트들[0].detail, /SYNK LEVEL\(HTTP_503, 12월 25일부터\)/);
  assert.deepEqual(한날(같음, { 처음: { '다름:level:라이브': '2027-01-05' } }, '2026-12-25').새상태, { 처음: {} }, '앞날의 기록은 믿지 않는다');
  assert.deepEqual(한날({ ...같음, 라이브: null }, {}, '2026-12-25').이벤트들, [], '라이브를 안 본 날은 라이브를 견주지 않는다');
});

test('라이브받기: 끊김 · 5xx · 잘림은 두 번 더 받고, 404 · PDF 아님 · 다른 곳으로 넘김은 다시 받지 않으며, 압축 응답은 길이를 보지 않는다', async () => {
  const 응답 = (몸, { status = 200, url = 'https://synk.im/apps/synk-level.pdf', 머리 = {} } = {}) => ({
    ok: status >= 200 && status < 300, status, url,
    headers: { get: (k) => 머리[k.toLowerCase()] ?? null },
    arrayBuffer: async () => { const b = Buffer.from(몸); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); },
  });
  const 부름 = (차례) => { const 받은 = []; return { 받은, fetchImpl: async (주소, o) => { 받은.push({ 주소, o }); const x = 차례[Math.min(받은.length - 1, 차례.length - 1)]; if (x instanceof Error) throw x; return x; } }; };
  const 쉰 = [];
  const 쉬기 = async (ms) => { 쉰.push(ms); };
  const pdf = '%PDF-1.7 소개서';
  let f = 부름([Object.assign(new Error('끊김'), { code: 'ECONNRESET' }), 응답('', { status: 503 }), 응답(pdf)]);
  let r = await 라이브받기('https://synk.im/apps/synk-level.pdf', { fetchImpl: f.fetchImpl, 쉬기 });
  assert.equal(r.ok, true);
  assert.match(r.sha, /^[0-9a-f]{64}$/);
  assert.equal(f.받은.length, 3);
  assert.deepEqual(쉰, [2000, 5000]);
  assert.equal(f.받은[0].주소, 'https://synk.im/apps/synk-level.pdf', '사람이 받는 주소 그대로 받는다');
  assert.equal(f.받은[0].o.cache, 'no-store');
  for (const [답, 까닭] of [[응답('', { status: 404 }), 'HTTP_404'], [응답('<html>404</html>'), 'NOT_PDF'], [응답(pdf, { url: 'https://example.com/x.pdf' }), 'REDIRECTED'], [응답('', { status: 403 }), 'HTTP_403']]) {
    f = 부름([답]);
    r = await 라이브받기('https://synk.im/apps/synk-level.pdf', { fetchImpl: f.fetchImpl, 쉬기 });
    assert.deepEqual(r, { ok: false, 까닭 }, 까닭);
    assert.equal(f.받은.length, 1, 까닭);
  }
  f = 부름([응답(pdf, { 머리: { 'content-length': '999' } })]);
  r = await 라이브받기('https://synk.im/apps/synk-level.pdf', { fetchImpl: f.fetchImpl, 쉬기 });
  assert.deepEqual(r, { ok: false, 까닭: 'TRUNCATED' });
  assert.equal(f.받은.length, 3);
  f = 부름([응답(pdf, { 머리: { 'content-length': '999', 'content-encoding': 'gzip' } })]);
  assert.equal((await 라이브받기('https://synk.im/apps/synk-level.pdf', { fetchImpl: f.fetchImpl, 쉬기 })).ok, true);
  f = 부름([응답(pdf, { 머리: { 'content-length': String(Buffer.byteLength(pdf)) } })]);
  assert.equal((await 라이브받기('https://synk.im/apps/synk-level.pdf', { fetchImpl: f.fetchImpl, 쉬기 })).ok, true);
});

test('판읽기와 결정행들: 장의 머리 상태와 기록 절의 적음만, 결정은 부터 날 이후 행의 제목만, 부터 달부터의 보관도 읽는다', (t) => {
  const d = 임시(t);
  쓰기(d, 'docs/오리진/판/261220-LIFE-level-monthly.md', [
    '# SYNK LEVEL 달마다 35분 점검', '', '- 상태: 보류', '- 부서: LIFE', '', '## 만들 것', '', '- 2026-12-20 10:00 가짜: 적음 — 기록 절 밖의 줄', '',
    '## 기록', '', '- 2026-12-20 10:00 Claude Opus 5.5 · 담당, claude/x: 보류 — 글: 판 밖에서 만든다', '- 2026-12-21 11:00 Claude Opus 5.5 · 담당, claude/x: 적음 — 만들어 공개함: master abc1234',
    '- 2026-12-21 12:00 Claude Opus 5.5 · 담당, claude/x: 설계검토 — 설계 「x」',
    '- 2026-12-21 13:00 Claude Opus 5.5 · 담당, claude/x: 보류 — 글: 다시 보류: 적음 — 상태 줄 글 안의 꼴', '',
  ].join('\n'));
  쓰기(d, 'docs/오리진/판/README.md', '# 판\n- 상태: 반영됨\n');
  쓰기(d, 'docs/오리진/판/_틀.md', '# 틀\n- 상태: 반영됨\n');
  const 판 = 판읽기(path.join(d, 'docs/오리진/판'));
  assert.deepEqual(판, [{ id: '261220-LIFE-level-monthly', 제목: 'SYNK LEVEL 달마다 35분 점검', 상태: '보류', 적음: [{ 날: '2026-12-21', 글: '만들어 공개함: master abc1234' }] }]);
  assert.throws(() => 판읽기(path.join(d, '없음')), { code: 'SHAPE_CHANGED' });
  쓰기(d, 'docs/_ops/결정.md', '| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n| 2026-12-22 | 확정 | [SYNK LEVEL 달마다 35분 점검 공개 · 유호님 「좋아」](x.md) 본문 | 근거 |\n| 2026-12-21 | 확정 | [2026-12-22 결정으로 바뀜] [바뀐 행 · 말](x.md) 본문 | 근거 |\n| 2026-12-18 | 확정 | [옛 행 · 말](x.md) 본문 | 근거 |\n');
  쓰기(d, 'docs/_ops/보관/결정_2026-12.md', '| 2026-12-19 | 확정 | [보관된 행 · 말](x.md) 본문 | 근거 |\n');
  쓰기(d, 'docs/_ops/보관/결정_2026-11.md', '| 2026-11-30 | 확정 | [지난달 · 말](x.md) 본문 | 근거 |\n');
  assert.deepEqual(결정행들(d, '2026-12-19'), [{ 날: '2026-12-22', 제목: 'SYNK LEVEL 달마다 35분 점검 공개' }, { 날: '2026-12-21', 제목: '바뀐 행' }, { 날: '2026-12-19', 제목: '보관된 행' }]);
});

test('점검: 가짜 저장소에서 원고 · 판 · 결정 · 세 사본을 읽고, 쓰기를 줄 때만 처음 본 날을 기록하며, 라이브를 끄면 synk.im을 부르지 않는다', async (t) => {
  const d = 임시(t);
  쓰기(d, 'docs/발표물/앱소개서_감시.json', JSON.stringify(설정));
  쓰기(d, 설정.소개서[0].원고, 기본원고);
  쓰기(d, 설정.소개서[1].원고, 원고(['SYNK PATH'], ['2027년 2월에 정식 출시합니다.']));
  쓰기(d, 설정.소개서[0].pdf, '%PDF-1.7 a');
  쓰기(d, 설정.소개서[0].홈, '%PDF-1.7 a');
  쓰기(d, 'docs/오리진/판/261230-LIFE-level-comeback.md', '# SYNK LEVEL 컴백 준비\n\n- 상태: 반영됨\n');
  쓰기(d, 'docs/_ops/결정.md', '| 2026-12-22 | 확정 | [SYNK LEVEL 달마다 35분 점검 공개 · 말](x.md) 본문 | 근거 |\n');
  const 상태파일 = path.join(d, '상태', '앱소개서점검.json');
  const 받은 = [];
  const fetchImpl = async (주소) => { 받은.push(주소); return { ok: true, status: 200, url: 주소, headers: { get: () => null }, arrayBuffer: async () => new TextEncoder().encode('%PDF-1.7 b').buffer }; };
  const 공통 = { 설정파일: path.join(d, 'docs/발표물/앱소개서_감시.json'), 뿌리: d, fetchImpl, 상태파일 };
  const r = await 점검({ ...공통, 지금: 날('2026-12-25'), 쓰기: false });
  assert.deepEqual(r.이벤트들.map((e) => e.id).sort(), ['app-intro-promise-level-comeback', 'app-intro-promise-level-monthly-check']);
  assert.deepEqual(받은, ['https://synk.im/apps/synk-level.pdf']);
  assert.equal(fs.existsSync(상태파일), false, '쓰기를 주지 않으면 기록하지 않는다');
  await 점검({ ...공통, 지금: 날('2026-12-25'), 쓰기: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(상태파일, 'utf8')), { 처음: { '다름:level:라이브': '2026-12-25' } });
  const 다음날 = await 점검({ ...공통, 지금: 날('2026-12-26'), 쓰기: true });
  assert.ok(다음날.이벤트들.some((e) => e.id === 'app-intro-copies'));
  fs.writeFileSync(상태파일, '{깨짐');
  assert.deepEqual((await 점검({ ...공통, 지금: 날('2026-12-26'), 쓰기: false })).이벤트들.filter((e) => e.id === 'app-intro-copies'), [], '깨진 기록은 첫날로 본다');
  받은.length = 0;
  await 점검({ ...공통, 지금: 날('2026-12-26'), 라이브: false });
  assert.deepEqual(받은, []);
  쓰기(d, 'docs/발표물/앱소개서_감시.json', JSON.stringify({ ...설정, 약속: [{ ...설정.약속[0], 신호: [{ 장찾기: ['('] }] }] }));
  await assert.rejects(점검({ ...공통, 지금: 날('2026-12-26') }), { code: 'SHAPE_CHANGED' });
});

test('감시 목록 꼴: 모르는 신호, 깨진 정규식, 겹친 id, 소개서 없는 약속의 글, 홈과 주소 이름 어긋남을 거절한다', (t) => {
  const d = 임시(t);
  const 거절 = (바꿈) => {
    const f = 쓰기(d, '감시.json', JSON.stringify(바꿈(structuredClone(설정))));
    assert.throws(() => 설정읽기(f), { code: 'SHAPE_CHANGED' });
  };
  거절((s) => { s.약속[0].신호 = [{ 모름: 1 }]; return s; });
  거절((s) => { s.약속[0].신호 = [{ 결정찾기: ['('] }]; return s; });
  거절((s) => { s.약속[0].신호 = [{ 날: '2027-2-1' }]; return s; });
  거절((s) => { s.약속[0].신호 = [{ 날: '2027-02-01', 장: '261230-LIFE-x' }]; return s; });
  거절((s) => { s.약속[1].id = s.약속[0].id; return s; });
  거절((s) => { s.약속[3].글 = ['솔리오']; return s; });
  거절((s) => { delete s.약속[3].비공개; return s; });
  거절((s) => { s.약속[0].소개서 = ['없는-소개서']; return s; });
  거절((s) => { s.소개서[0].홈 = 'experiences/synk-home-v2/public/apps/synk-levels.pdf'; return s; });
  거절((s) => { delete s.소개서[0].주소; return s; });
  거절((s) => { s.부터 = '12-19'; return s; });
  거절((s) => { s.소개서[1].표지 = '('; return s; });
  거절((s) => { s.소개서[1].표지 = 'удахгүй|'; return s; });
  거절((s) => { s.소개서[1].표지 = ' '; return s; });
  거절((s) => { s.소개서[1].표지 = 5; return s; });
  assert.doesNotThrow(() => 설정읽기(쓰기(d, '감시.json', JSON.stringify(설정))));
  const 몽골어 = structuredClone(설정);
  몽골어.소개서[1].표지 = 'удахгүй нээгдэнэ';
  assert.doesNotThrow(() => 설정읽기(쓰기(d, '감시.json', JSON.stringify(몽골어))));
});

// ── 저장소 시험: 원고 HTML과 감시 목록만 읽는다 ──

const 저장소설정 = 설정읽기(기본설정파일);
const 저장소원고 = Object.fromEntries(저장소설정.소개서.map((x) => [x.id, 쪽나누기(fs.readFileSync(path.join(뿌리, x.원고), 'utf8'))]));

test('저장소: 소개서 원고는 모두 감시 목록에 있고, 쪽을 셀 수 있다', () => {
  const 등록 = new Set(저장소설정.소개서.map((x) => x.원고));
  const 원고들 = fs.readdirSync(path.join(뿌리, 'docs', '발표물')).filter((n) => /^_src_앱소개서_.+\.html$/.test(n)).map((n) => `docs/발표물/${n}`);
  assert.ok(원고들.length >= 6);
  assert.deepEqual(원고들.filter((f) => !등록.has(f)), [], '새 소개서 원고는 docs/발표물/앱소개서_감시.json에 등록한다');
  for (const x of 저장소설정.소개서) {
    const 쪽수 = 저장소원고[x.id].length;
    // 12월 24일 개정한 Calm 원고와 PDF는 표지부터 시작하기까지 아홉 쪽이다.
    if (x.id === 'calm') assert.equal(쪽수, 9, `calm 소개서에서 ${쪽수}쪽을 읽었다. PDF의 9쪽과 대조한다.`);
    else assert.ok(쪽수 >= 10, `${x.id} 소개서에서 ${쪽수}쪽을 읽었다. 10쪽 이상이어야 한다.`);
  }
});

test('저장소: 끝을 적지 않은 약속은 그 소개서에 약속 줄로 남아 있고, 표지가 있는 문장은 모두 어느 약속이나 허용 머리글이 맡는다', () => {
  for (const p of 저장소설정.약속.filter((x) => !x.끝 && x.소개서.length)) {
    for (const i of p.소개서) assert.ok(약속자리(저장소원고[i], p.글, 소개서표지(저장소설정.소개서.find((x) => x.id === i))).length, `${p.id}: ${i} 소개서에 약속 줄(표지와 「${p.글.join('」이나 「')}」가 한 문장)이 없다. 고쳤으면 끝을 적는다`);
  }
  for (const x of 저장소설정.소개서) {
    const 낱말 = 저장소설정.약속.filter((p) => !p.끝 && p.소개서.includes(x.id)).flatMap((p) => p.글);
    const 남은 = 맡지않은줄(저장소원고[x.id], 낱말, x.허용 || [], 소개서표지(x));
    assert.deepEqual(남은.map((s) => `${s.쪽}쪽 ${s.문장}`), [], `${x.id}: 감시 목록에 없는 출시 예정 줄. 약속을 더하거나 머리글이면 허용에 넣는다`);
  }
  assert.ok(표지.test('출시예정'));
});

test('저장소: 홈이 거는 소개서 PDF와 감시 목록의 홈 사본 · synk.im 주소가 같은 묶음이다', () => {
  const 공개 = path.join(뿌리, 'experiences', 'synk-home-v2', 'public');
  const 걸린 = new Set();
  const 걷기 = (폴더) => {
    for (const e of fs.readdirSync(폴더, { withFileTypes: true })) {
      const f = path.join(폴더, e.name);
      if (e.isDirectory()) { if (!['node_modules', 'assets', 'apps'].includes(e.name)) 걷기(f); }
      else if (e.name.endsWith('.html')) for (const m of fs.readFileSync(f, 'utf8').matchAll(/["'(]\/apps\/([a-z0-9-]+\.pdf)/g)) 걸린.add(m[1]);
    }
  };
  걷기(공개);
  const 목록 = 저장소설정.소개서.filter((x) => x.홈);
  assert.deepEqual([...걸린].sort(), 목록.map((x) => path.posix.basename(x.홈)).sort());
  for (const x of 목록) assert.equal(x.주소, `https://synk.im/apps/${path.posix.basename(x.홈)}`);
});
