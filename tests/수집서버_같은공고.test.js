'use strict';
// 같은 공고 정리와 다시 심사 시험(2026-12-25): 판정이 「같은 공고」라며 거른 카드가 서로를 가리켜 한 장도 안 남는 일이 없어야 하고, 이미 그렇게
// 사라진 공고는 한 장이 돌아와야 한다. 자동화 서버가 「신청할 수 없다」고 확인한 공고는 화면에서 빠지고, 기준이 바뀐 칸의 통과 카드는 하루 정한 장수씩
// 다시 심사된다. 바깥 인터넷과 AI는 부르지 않는다(근거 읽기와 판정 답은 가짜다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 뿌리폴더 = path.resolve(__dirname, '..');
const 부르기 = (상대) => import(pathToFileURL(path.join(뿌리폴더, 'tools', '수집서버', 상대)).href);
const 자격 = require('../tools/lib/contest-eligibility.cjs');
const iso = (ms) => new Date(ms).toISOString();
const 지금 = Date.UTC(2026, 11, 25, 3, 0); // 12-25 12:00 KST
const 읽기 = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
function 임시뿌리(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-same-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const 거름 = (reason = '같은 공고가 이미 있어요') => ({ status: 'filtered', reason, by: 'GPT', at: iso(지금 - 864e5) });
const 통과 = () => ({ status: 'pass', reason: '조건에 맞아요.', by: 'GPT', at: iso(지금 - 864e5) });
/** 저장된 카드 꼴. 확인은 원문에서 확인된 사실의 수다. */
function 카드(id, 덧 = {}, 확인 = 0) {
  return {
    id, section: 'contest', title: `공고 ${id}`, url: null, officialUrl: `https://gongmo.synk-qa.kr/${id}`, organizer: '가상재단', round: '2026', deadline: '2027-01-20',
    aiClause: 'allowed', summary: 'AI 영상 공모', eligibility: '누구나', whyUs: '낼 만하다', labels: [], lastSeenAt: iso(지금 - 864e5), firstSeenAt: iso(지금 - 5 * 864e5), changedAt: iso(지금 - 864e5),
    facts: Array.from({ length: 확인 }, (_, i) => ({ name: `사실${i}`, value: '값', sourceUrl: null, quote: null, check: '확인됨' })), screen: 통과(), ...덧,
  };
}
const 묶기 = (...cards) => Object.fromEntries(cards.map((c) => [c.id, c]));

test('대표찾기: 남길 카드를 끝까지 따라가 화면에 있는지, 안 씀인지, 진짜 까닭인지, 지났는지, 서로 가리키는지, 사라졌는지 가른다', async () => {
  const { 대표찾기 } = await 부르기('lib/같은공고.mjs');
  const cards = 묶기(
    카드('산것'), 카드('가', { screen: 거름(), dupOf: '산것' }), 카드('나', { screen: 거름(), dupOf: '가' }),
    카드('안쓴것', { screen: 거름(), decision: { status: '안 씀' } }), 카드('다', { screen: 거름(), rejectedLike: '안쓴것' }), 카드('라', { screen: 거름(), dupOf: '다' }),
    카드('닫힘', { screen: 거름('접수가 끝났어요') }), 카드('마', { screen: 거름(), dupOf: '닫힘' }),
    카드('지난것', { screen: { status: 'expired', reason: '', by: '코드', at: iso(지금) } }), 카드('바', { screen: 거름(), dupOf: '지난것' }),
    // 「지남」으로 옮겨지지 않았어도 마감이 지났으면 지난 것이다. 다른 까닭으로 걸러진 카드는 그 까닭이 남는다
    카드('안옮긴것', { deadline: '2026-12-24' }), 카드('마감거름', { deadline: '2026-12-10', screen: 거름('마감이 지났어요(2026-12-10)') }), 카드('입찰', { deadline: '2026-12-10', screen: 거름('국내 입찰 공고예요.') }),
    카드('오늘까지', { deadline: '2026-12-25' }),
    카드('돌1', { screen: 거름(), dupOf: '돌2' }), 카드('돌2', { screen: 거름(), dupOf: '돌3' }), 카드('돌3', { screen: 거름(), dupOf: '돌1' }), 카드('꼬리', { screen: 거름(), dupOf: '돌2' }),
    카드('사', { screen: 거름(), dupOf: '없는것' }), 카드('아', { screen: 거름(), dupOf: '옛이름' }),
    카드('고른것', { screen: 거름(), decision: { status: '써 볼 것' } }), 카드('자', { screen: 거름(), dupOf: '고른것' }),
    // 사람이 고른 공고도 마감이 지났으면 연장 공고를 막지 않는다. 「안 씀」은 마감이 지나도 「안 씀」이다
    ...['써 볼 것', '보류', '안 씀'].map((status) => 카드('지난 ' + status, { deadline: '2026-12-10', decision: { status } })),
    // 근거 주소가 없어 코드가 거른 카드는 남길 카드가 아니다. 앞서 적힌 짝이 남아 있어도 따라가지 않는다
    카드('근거없음', { screen: { status: 'filtered', reason: '근거 주소가 하나도 없어요.', by: '코드', at: iso(지금) }, dupOf: '산것' }), 카드('차', { screen: 거름(), dupOf: '근거없음' }),
  );
  const 끝 = (id) => { const r = 대표찾기(cards, { 옛이름: '산것' }, id, '2026-12-25'); return [r.끝, r.카드?.id ?? null]; };
  assert.deepEqual(['안옮긴것', '마감거름', '입찰', '오늘까지'].map((id) => 끝(id)[0]), ['지남', '지남', '까닭', '산']);
  assert.deepEqual(['지난 써 볼 것', '지난 보류', '지난 안 씀', '차'].map((id) => 끝(id)[0]), ['지남', '지남', '안 씀', '없음']);
  // 마감이 지난 카드를 거른 까닭이 어떤 말투든 지난 것으로 보고, 짝의 제목에 든 「마감」은 까닭으로 읽지 않는다
  for (const [까닭, 바람] of [['접수가 이미 끝난 공고예요', '지남'], ['접수 기한이 지나 신청할 수 없어요', '지남'], ['신청 기간이 지난 공고예요', '지남'], ['접수가 끝나서 낼 수 없어요', '지남'], ['이미 닫힌 공고예요', '지남'],
    ['특정 학교 재학생만 낼 수 있어요', '까닭'], ['특정 학교 재학생만 낼 수 있어요 (같은 공고로 보이는 카드: 봄 영상제 2회(연장 마감))', '까닭'], ['응모 자격이 지나치게 좁아요', '까닭']]) {
    assert.equal(대표찾기(묶기(카드('앞', { deadline: '2026-12-10', screen: 거름(까닭) })), {}, '앞', '2026-12-25').끝, 바람, 까닭);
  }
  assert.deepEqual(끝('나'), ['산', '산것'], '두 걸음을 건너 남은 카드에 닿는다');
  assert.deepEqual(끝('아'), ['산', '산것'], '합쳐져 이름이 바뀐 카드도 따라간다');
  assert.deepEqual(끝('라'), ['안 씀', '안쓴것']);
  assert.deepEqual(끝('자'), ['산', '고른것'], '사람이 고른 카드는 걸러졌던 카드라도 화면에 있다');
  assert.deepEqual(끝('마'), ['까닭', '닫힘']);
  assert.deepEqual(끝('바'), ['지남', '지난것']);
  assert.deepEqual(끝('사'), ['없음', null]);
  for (const id of ['돌1', '돌2', '돌3', '꼬리']) assert.deepEqual(끝(id), ['되돌이', null], id);
  assert.equal(new Set(['돌1', '돌2', '돌3', '꼬리'].map((id) => 대표찾기(cards, {}, id, '2026-12-25').표)).size, 1, '한 고리와 거기 매달린 카드는 같은 묶음으로 센다');
});

test('겹침까닭인가: 「같은 공고」라는 까닭만 겹침으로 보고, 다른 까닭에 짝을 함께 적은 답은 그 까닭으로 거르게 둔다', async () => {
  const { 겹침까닭인가 } = await 부르기('lib/같은공고.mjs');
  for (const 글 of ['같은 공고가 이미 있어요', '[우선:상 · 부서:ARTIST] 같은 공고가 이미 있어요', '동일한 공고', '동일 공고가 있어요', '같은 소식이 이미 있어요', '중복된 카드예요',
    '같은 공고로 보여요', '같은 공고가 다른 주소로 있어요', '같은 공고예요, 정보가 더 적어요', '중복 공고로 보여요', '이미 수집한 공고예요', '이미 떠 있는 공고예요', '같은 공고네요', '같은 공고여서 제외해요', '2026. 12. 31. 마감인 같은 공고가 이미 있어요']) assert.equal(겹침까닭인가(글), true, 글);
  for (const 글 of ['접수가 끝났어요', '학생만 낼 수 있어요. 같은 공고도 있어요', '', null, '같은데 다르다',
    '같은 국내 대학의 학부·석사 과정 학생 3인 팀만 신청할 수 있어요.', '같은 프롬프트와 설정으로 만든 비교 영상은 있지만 근거가 없어요.', '같은 소재로 만든 영상이 많아 새롭지 않아요', '같은 글로벌 캠페인이라 배울 점이 없어요',
    '같은 지역에 있는 업체만 신청할 수 있어요', '같은 대학에 있는 연구실만 받아요', '동일 업종에 있는 기업만 받아요', '같은 공고문에 학생만 낼 수 있다고 적혀 있어요']) assert.equal(겹침까닭인가(글), false, String(글));
  // 짝을 함께 적은 답은 말투가 달라도 겹침이다. 놓치면 서로를 가리킨 두 장이 함께 사라진다
  for (const 글 of ['이미 같은 공고가 있어요', '이미 있는 카드와 같은 공고예요', '같은 지원사업이 이미 있어요. 유료 결제 필수', '주최와 마감이 같아요', '중복 등록이에요',
    '주최와 마감이 모두 같고 정보가 더 적어요', '기존 카드와 같음', '기존 공고와 겹칩니다', '살아있는 카드에 있는 공고예요', 'A.I. 영상제와 같은 공고예요', '제목만 조금 달라요']) assert.equal(겹침까닭인가(글, true), true, 글);
  for (const 글 of ['정원이 차서 신규 참가 신청이 12월 1일에 조기 마감됐어요. (같은 공고로 보이는 카드: 봄 공모)', '접수가 끝났어요 (같은 공고로 보이는 카드: 봄 공모)', '학생만 낼 수 있어요. 같은 공고도 있어요',
    '이미 모집이 끝났어요', '이미 모집 인원이 다 차서 신규 신청이 닫혔어요', '같은 대학에 있는 연구실만 받아요', '국내 입찰 공고예요']) assert.equal(겹침까닭인가(글, true), false, 글);
});

test('묶음살리기: 서로 가리키다 함께 빠진 공고는 확인된 사실이 가장 많은 열린 카드 한 장만 되살리고, 다시 돌려도 또 살리지 않는다', async () => {
  const { 묶음살리기, 대표찾기 } = await 부르기('lib/같은공고.mjs');
  const cards = 묶기(
    카드('가1', { screen: 거름(), dupOf: '가2' }, 1), 카드('가2', { screen: 거름(), dupOf: '가1', judgedSha: 'x' }, 4), 카드('가3', { screen: 거름(), dupOf: '가1' }, 9),
    // 확인된 사실이 가장 많은 것이 마감을 지났으면 열린 것을 고른다
    카드('나1', { screen: 거름(), dupOf: '나2', deadline: '2026-12-20' }, 9), 카드('나2', { screen: 거름(), dupOf: '나1' }, 0),
    // 모두 지났으면 그대로 둔다
    카드('다1', { screen: 거름(), dupOf: '다2', deadline: '2026-12-01' }), 카드('다2', { screen: 거름(), dupOf: '다1', deadline: '2026-12-02' }),
    // 마감이 적힌 카드가 지났고 나머지는 마감을 모르면 열렸다고 보지 않는다
    카드('라1', { screen: 거름(), dupOf: '라2', deadline: '2026-12-02' }), 카드('라2', { screen: 거름(), dupOf: '라1', deadline: null }),
    // 상시 모집처럼 묶음 전체에 마감이 없으면 열린 것이다
    카드('마1', { screen: 거름(), dupOf: '마2', deadline: null }), 카드('마2', { screen: 거름(), dupOf: '마1', deadline: null }, 2),
    // 남길 카드가 마감을 지났는데 이 카드의 마감은 남았으면(연장 공고) 이 카드를 살린다
    카드('바1', { screen: { status: 'expired', reason: '', by: '코드', at: iso(지금) }, deadline: '2026-12-01' }), 카드('바2', { screen: 거름(), dupOf: '바1' }),
    // 통과로 남은 카드라도 마감을 지났으면 마찬가지다. 사람이 「써 볼 것」으로 고른 카드여도 그렇다
    카드('차1', { deadline: '2026-12-10' }), 카드('차2', { screen: 거름(), dupOf: '차1' }),
    카드('타1', { deadline: '2026-12-10', decision: { status: '써 볼 것' } }), 카드('타2', { screen: 거름(), dupOf: '타1' }),
    // 근거 주소가 없는 카드를 가리켜 빠졌으면 근거가 있는 카드를 살린다
    카드('파1', { screen: { status: 'filtered', reason: '근거 주소가 하나도 없어요.', by: '코드', at: iso(지금) }, dupOf: '파2' }, 9), 카드('파2', { screen: 거름(), dupOf: '파1' }),
    // 화면에 남은 카드가 있거나 진짜 까닭이 있거나 사람이 안 쓴다고 한 공고, 사람이 고른 카드는 건드리지 않는다
    카드('산것'), 카드('사', { screen: 거름(), dupOf: '산것' }), 카드('닫힘', { screen: 거름('접수가 끝났어요') }), 카드('아', { screen: 거름(), dupOf: '닫힘' }),
    카드('안쓴것', { decision: { status: '안 씀' }, deadline: '2026-12-10' }), 카드('자', { screen: 거름(), rejectedLike: '안쓴것' }),
    // 「안 씀」을 거두셨고 그 공고가 지났으면 같다며 빠졌던 연장 공고 한 장이 돌아온다
    카드('거둔것', { deadline: '2026-12-10' }), 카드('하1', { screen: 거름(), rejectedLike: '거둔것' }, 1), 카드('하2', { screen: 거름(), rejectedLike: '거둔것' }),
  );
  const 앞 = structuredClone(cards);
  const 살린 = 묶음살리기(cards, {}, 지금);
  assert.deepEqual(살린.map((c) => c.id).sort(), ['가3', '나2', '마2', '바2', '차2', '타2', '파2', '하1'].sort());
  assert.deepEqual([cards.하2.dupOf, cards.하2.rejectedLike], ['하1', undefined]);
  for (const c of 살린) assert.deepEqual([c.screen.status, c.judgedSha, c.dupOf, c.rejectedLike], ['pending', null, undefined, undefined], `${c.id}: 판정을 다시 받게 판단 전으로 되돌린다`);
  assert.deepEqual([cards.가1.dupOf, cards.가2.dupOf, cards.나1.dupOf], ['가3', '가3', '나2'], '나머지는 되살린 카드를 가리킨다');
  for (const id of ['다1', '다2', '라1', '라2', '사', '아', '자', '산것', '안쓴것', '닫힘', '타1', '파1']) assert.deepEqual(cards[id], 앞[id], `${id}는 그대로`);
  assert.equal(대표찾기(cards, {}, '가1', '2026-12-25').끝, '산');
  assert.deepEqual(묶음살리기(cards, {}, 지금), [], '두 번째에는 살릴 것이 없다');

  // 소식과 소재 칸은 요즘 다시 본 것만 살린다
  const 소식 = (id, dupOf, 날) => 카드(id, { section: 'content', deadline: null, screen: 거름(), dupOf, lastSeenAt: iso(지금 - 날 * 864e5) });
  const 소식들 = 묶기(소식('새1', '새2', 9), 소식('새2', '새1', 2), 소식('옛1', '옛2', 9), 소식('옛2', '옛1', 12));
  assert.deepEqual(묶음살리기(소식들, {}, 지금, { 최근: 7 * 864e5 }).map((c) => c.id), ['새2']);
});

test('앞겹침잇기: 짝을 글로만 적어 둔 옛 카드를 제목으로 잇고, 까닭 글이 잘려 제목이 끊겼어도 잇는다', async () => {
  const { 앞겹침잇기, 묶음살리기 } = await 부르기('lib/같은공고.mjs');
  const 긴 = '아주 긴 이름의 2026 청년 인공지능 영상 콘텐츠 창작 지원 공모전 일반부';
  const cards = 묶기(
    카드('가', { title: '봄 공모', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 봄 공모전)') }), 카드('나', { title: '봄 공모전', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 봄 공모)') }, 3),
    카드('다', { title: '긴 공고', screen: 거름(`같은 공고가 이미 있어요 (같은 공고로 보이는 카드: ${긴.slice(0, 30)}`) }), 카드('라', { title: 긴 }),
    카드('마', { title: '같은 이름', screen: 거름() }), 카드('바', { title: '같은 이름' }), 카드('사', { title: '짝', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 같은 이름)') }),
    카드('아', { title: '다른 까닭', screen: 거름('학생만 내요 (같은 공고로 보이는 카드: 봄 공모)') }),
    // 짝이 다른 카드에 합쳐지거나 지워져 그 제목이 이제 없다
    카드('자', { title: '짝 잃은 공고', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 사라진 이름)') }), 카드('차', { title: '같은 짝을 잃은 공고', screen: 거름('이미 같은 공고가 있어요 (같은 공고로 보이는 카드: 사라진 이름)') }, 1),
  );
  assert.equal(앞겹침잇기(cards), 6);
  assert.deepEqual([cards.가.dupOf, cards.나.dupOf, cards.다.dupOf, cards.사.dupOf, cards.아.dupOf, cards.마.dupOf], ['나', '가', '라', '바', undefined, undefined],
    '이름이 같은 카드가 둘이면 화면에 남은 쪽을 가리킨다');
  assert.deepEqual(묶음살리기(cards, {}, 지금).map((c) => c.id), ['나', '차'], '사라진 짝을 함께 가리키던 카드들은 한 묶음이다');
  assert.equal(앞겹침잇기(cards), 0);
});

test('견줄줄: 화면에서 이미 빠진 카드에는 그 까닭을 붙여 판정에 보이고, 남은 카드로 이어지는 겹친 카드에는 붙이지 않는다', async () => {
  const { 견줄줄 } = await 부르기('lib/같은공고.mjs');
  const cards = 묶기(카드('산것'), 카드('가', { screen: 거름(), dupOf: '산것' }), 카드('닫힘', { screen: 거름('접수가 끝났어요') }), 카드('나', { screen: 거름(), dupOf: '닫힘' }),
    카드('지난것', { screen: { status: 'expired', reason: '', by: '코드', at: iso(지금) } }), 카드('안쓴것', { screen: 거름('조건에 맞지 않아요'), decision: { status: '안 씀' } }));
  const 빠짐 = (id) => 견줄줄(cards, {}, cards[id], '2026-12-25').filteredOut;
  assert.deepEqual(견줄줄(cards, {}, cards.산것, '2026-12-25'), { id: '산것', title: '공고 산것', organizer: '가상재단', deadline: '2027-01-20' });
  assert.deepEqual(['가', '안쓴것'].map(빠짐), [undefined, undefined]);
  assert.deepEqual(['닫힘', '나', '지난것'].map(빠짐), ['접수가 끝났어요', '접수가 끝났어요', '마감이 지났어요']);
});

/* ── 선별 한 바퀴로 ───────────────────────────────────────── */

const 근거읽기 = async () => ({ 됨: false, 까닭: '없는 쪽' });
/** 카드들을 저장해 둔 뿌리. 지문은 실제 코드로 셈해 이미 판정받은 카드로 만든다. */
async function 저장된판(t, cards) {
  const 뿌리 = 임시뿌리(t);
  const { 내용해시 } = await 부르기('lib/맞추기.mjs');
  for (const c of Object.values(cards)) { c.contentSha = 내용해시(c); if (c.judgedSha === undefined) c.judgedSha = c.contentSha; }
  for (const d of ['cards', 'state']) fs.mkdirSync(path.join(뿌리, d), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify({ version: 1, cards }));
  return 뿌리;
}
const 판정답 = (판정, 뿌리, batchId, now, results) => {
  fs.mkdirSync(path.join(뿌리, 'inbox', 'gpt'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'gpt', `judge-${batchId}-a1b2.json`), JSON.stringify({ schema: 판정.답꼴, batchId, section: 'contest', status: 'ok', code: null, model: 'gpt-6.3-astra', account: 'x', finishedAt: iso(now), results }));
};
const 답한줄 = (id, verdict = 'pass', dupOf = null, reason = null) => ({ id, verdict, reason: reason || (verdict === 'pass' ? '조건에 맞아요.' : '같은 공고가 이미 있어요'), dupOf });

test('닮은카드: 흔한 낱말만 같은 공고가 아니라 그 공고에만 나오는 낱말이 겹치는 카드를 고르고, 판정에는 오래된 것이어도 함께 보인다', async (t) => {
  const { 닮은카드 } = await 부르기('lib/같은공고.mjs');
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 이름들 = (감, 후보) => 닮은카드([{ title: 감 }], 후보.map((title) => ({ title }))).map((c) => c.title);
  const 흔한것 = Array.from({ length: 40 }, (_, i) => `제${i + 1}회 2027 AI 영상 공모전 기관${i}`);
  assert.deepEqual(이름들('Berlin AI Film Festival (2nd Edition) 2027 공모전', [...흔한것, 'Berlin AI Film Festival — 제2회 (연장 마감)']), ['Berlin AI Film Festival — 제2회 (연장 마감)']);
  assert.deepEqual(이름들('2026–27 스토리리그 AI 영상 예고편 공모전', [...흔한것, '2026–27 STORY LEAGUE Season 0 — AI 영상 예고편 공모전']), ['2026–27 STORY LEAGUE Season 0 — AI 영상 예고편 공모전']);
  assert.deepEqual(이름들('2027 AI 영상 공모전', 흔한것), [], '두루 나오는 낱말만 같으면 닮은 것이 아니다');
  assert.deepEqual(이름들('', [...흔한것, '']), []);
  const 부문들 = ['학생부', '일반부', '해외부', '시민 부문'].map((이름) => ({ title: `전주 단편영화제 ${이름}` }));
  assert.deepEqual(닮은카드([{ title: '전주 단편영화제 시민부' }], 부문들, 부문들.slice(0, 3)).map((c) => c.title), ['전주 단편영화제 시민 부문'], '이미 보이는 카드가 자리를 차지하지 않는다');

  // 최근에 본 통과 카드 160장이 앞을 채워도, 한 달 전에 본 같은 공고가 판정에 함께 간다.
  const { 내용해시 } = await 부르기('lib/맞추기.mjs');
  const { 재심사설정 } = await 부르기('lib/같은공고.mjs');
  const 산것 = (id, title, 날전) => 카드(id, { title, criteria: 재심사설정.contest.판, lastSeenAt: iso(지금 - 날전 * 864e5) });
  const cards = 묶기(...Array.from({ length: 160 }, (_, i) => 산것(`c:새${i}`, 흔한것[i % 40], 1)),
    산것('c:이미뜬것', 'Berlin AI Film Festival — 제2회 (연장 마감)', 30), 산것('c:상관없는것', '전국 어린이 그림 그리기 대회', 30),
    카드('c:빠진1', { title: 'Berlin AI Film Festival (2nd Edition)', screen: 거름(), dupOf: 'c:빠진2' }, 2), 카드('c:빠진2', { title: 'BAIFF 2027', screen: 거름(), dupOf: 'c:빠진1' }));
  for (const c of Object.values(cards)) { c.contentSha = 내용해시(c); c.judgedSha = c.contentSha; }
  const 뿌리 = await 저장된판(t, cards);
  await 선별돌리기({ 뿌리, 지금: () => 지금, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리: path.join(뿌리, '없음.json') });
  const 묶음 = 판정.기다리는묶음(뿌리).map((id) => 판정.묶음읽기(뿌리, id)).find((x) => x.cards.some((c) => c.id === 'c:빠진1'));
  assert.ok(묶음, '되살린 공고가 판정에 간다');
  const 보인것 = 묶음.live.map((c) => c.id);
  assert.ok(보인것.includes('c:이미뜬것') && !보인것.includes('c:상관없는것'), '이름이 닮은 것만 더 싣는다');
  assert.equal(new Set(보인것).size, 보인것.length, '같은 카드를 두 번 싣지 않는다');
});

test('판정이 서로를 같은 공고라고 답해도 한 장은 꼭 화면에 남고, 나중 바퀴에서 남은 카드마저 겹친다고 해도 지워지지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const { 대표찾기 } = await 부르기('lib/같은공고.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 새 = () => ({ screen: { status: 'pending', reason: '', by: '', at: iso(지금 - 864e5) }, judgedSha: null });
  const 뿌리 = await 저장된판(t, 묶기(카드('ca-1', 새()), 카드('ca-2', 새()), 카드('ca-3', 새()), 카드('ca-9', { screen: 거름('접수가 끝났어요'), deadline: '2026-12-31' })));
  const 돌리기 = (now) => 선별돌리기({ 뿌리, 지금: () => now, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리: path.join(뿌리, '없음.json') });
  const 카드들 = () => 읽기(뿌리, 'cards', 'contest.json').cards;
  const r1 = await 돌리기(지금);
  assert.equal(r1.묶음.length, 1);
  // 1바퀴: 셋이 돌아가며 서로를 가리킨다
  판정답(판정, 뿌리, r1.묶음[0], 지금 + 60e3, [답한줄('ca-1', 'filtered', 'ca-2'), 답한줄('ca-2', 'filtered', 'ca-3'), 답한줄('ca-3', 'filtered', 'ca-1')]);
  await 돌리기(지금 + 20 * 60e3);
  let c = 카드들();
  const 남은 = ['ca-1', 'ca-2', 'ca-3'].filter((id) => c[id].screen.status === 'pass');
  assert.equal(남은.length, 1, '셋 가운데 꼭 한 장이 남는다');
  assert.equal(c[남은[0]].screen.reason, '같은 공고로 본 카드가 화면에 남아 있지 않아 이 카드를 남겼어요.');
  for (const id of ['ca-1', 'ca-2', 'ca-3'].filter((x) => x !== 남은[0])) {
    const 대표 = 대표찾기(c, {}, id, '2026-12-25');
    assert.deepEqual([c[id].screen.status, 대표.끝, 대표.카드?.id], ['filtered', '산', 남은[0]], '나머지는 남은 카드로 이어진다');
  }

  // 2바퀴: 남은 카드의 마감이 바뀌어 다시 판정받는데, 이번에는 걸러진 카드와 같다고 한다
  const 저장 = 읽기(뿌리, 'cards', 'contest.json');
  const { 내용해시 } = await 부르기('lib/맞추기.mjs');
  저장.cards[남은[0]].deadline = '2027-01-25'; 저장.cards[남은[0]].contentSha = 내용해시(저장.cards[남은[0]]);
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify(저장));
  const r3 = await 돌리기(지금 + 60 * 60e3);
  assert.equal(r3.묶음.length, 1);
  const 묶음 = 판정.묶음읽기(뿌리, r3.묶음[0]);
  assert.deepEqual(묶음.cards.map((x) => x.id), [남은[0]]);
  const 걸린 = ['ca-1', 'ca-2', 'ca-3'].find((x) => x !== 남은[0]);
  // 이 묶음을 만든 뒤에야 걸러진 카드라면 견줄 목록에 실려 있을 수 있다
  묶음.live = [{ id: 걸린, title: '걸러진 카드', organizer: null, deadline: null }];
  const 묶음자리 = fs.readdirSync(뿌리, { recursive: true }).find((f) => path.basename(String(f)) === `${r3.묶음[0]}.json`);
  fs.writeFileSync(path.join(뿌리, String(묶음자리)), JSON.stringify(묶음));
  판정답(판정, 뿌리, r3.묶음[0], 지금 + 61 * 60e3, [답한줄(남은[0], 'filtered', 걸린)]);
  await 돌리기(지금 + 80 * 60e3);
  c = 카드들();
  assert.equal(c[남은[0]].screen.status, 'pass', '걸러진 카드를 가리킨 답으로는 마지막 한 장을 지우지 않는다');
  assert.equal(c['ca-9'].screen.reason, '접수가 끝났어요', '스스로의 까닭으로 걸러진 카드는 그대로다');
});

test('어느 카드와 같은지 적지 않은 「같은 공고」 답으로는 거르지 않고, 이번 카드와 같다며 빠졌던 이웃은 견줄 카드로 보이지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 새 = { screen: { status: 'pending', reason: '', by: '', at: iso(지금) }, judgedSha: null }, 한쪽 = 'https://gongmo.synk-qa.kr/one';
  const 뿌리 = await 저장된판(t, 묶기(카드('ce-1', { ...새, officialUrl: 한쪽, title: '가을 공모 일반부' }), 카드('ce-2', { officialUrl: 한쪽, title: '가을 공모 시민부', screen: 거름(), dupOf: 'ce-1' }),
    카드('ce-3', { ...새, title: '전혀 다른 공모' })));
  const 돌리기 = (now) => 선별돌리기({ 뿌리, 지금: () => now, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리: path.join(뿌리, '없음.json') });
  const r1 = await 돌리기(지금);
  assert.deepEqual(판정.묶음읽기(뿌리, r1.묶음[0]).live, [], '거꾸로 같다는 답을 부르지 않게 숨긴다');
  판정답(판정, 뿌리, r1.묶음[0], 지금 + 60e3, [답한줄('ce-1', 'filtered', '없는-id'), 답한줄('ce-3', 'filtered', null, '학생만 낼 수 있어요.')]);
  await 돌리기(지금 + 20 * 60e3);
  const c = 읽기(뿌리, 'cards', 'contest.json').cards;
  assert.deepEqual([c['ce-1'].screen.status, c['ce-1'].screen.reason], ['pass', '같은 공고가 있다는 답에 어느 카드인지 적혀 있지 않아 이 카드를 남겼어요.']);
  assert.deepEqual([c['ce-3'].screen.status, c['ce-2'].screen.status], ['filtered', 'filtered']);
});

test('진짜 까닭으로 걸러진 공고와 같다는 답은 그 까닭으로 거르고, 함께 지워져 있던 공고는 한 장이 돌아와 다시 판정받는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = await 저장된판(t, 묶기(
    카드('cb-1', { screen: 거름('학생만 낼 수 있어요.'), officialUrl: 'https://gongmo.synk-qa.kr/together' }),
    카드('cb-2', { screen: { status: 'pending', reason: '', by: '', at: iso(지금) }, judgedSha: null, officialUrl: 'https://gongmo.synk-qa.kr/together' }),
    카드('cb-3', { title: '여름 공모', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 여름 공모전)') }, 1),
    카드('cb-4', { title: '여름 공모전', screen: 거름('같은 공고가 이미 있어요 (같은 공고로 보이는 카드: 여름 공모)') }, 3),
  ));
  const 돌리기 = (now) => 선별돌리기({ 뿌리, 지금: () => now, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리: path.join(뿌리, '없음.json') });
  const r1 = await 돌리기(지금);
  const 묶음 = 판정.묶음읽기(뿌리, r1.묶음[0]);
  assert.deepEqual(묶음.cards.map((c) => c.id).sort(), ['cb-2', 'cb-4'], '되살린 카드도 새 카드와 함께 판정을 받는다');
  assert.deepEqual(묶음.live.find((c) => c.id === 'cb-1'), { id: 'cb-1', title: '공고 cb-1', organizer: '가상재단', deadline: '2027-01-20', filteredOut: '학생만 낼 수 있어요.' });
  assert.match(판정.판정프롬프트(묶음, 지금), /"filteredOut":"학생만 낼 수 있어요\."/, '빠진 까닭이 판정 요청문까지 간다');
  assert.deepEqual(읽기(뿌리, 'state', 'screen.json').revived.map((x) => x.id), ['cb-4']);
  판정답(판정, 뿌리, r1.묶음[0], 지금 + 60e3, [답한줄('cb-2', 'filtered', 'cb-1'), 답한줄('cb-4')]);
  await 돌리기(지금 + 20 * 60e3);
  const c = 읽기(뿌리, 'cards', 'contest.json').cards;
  assert.deepEqual([c['cb-2'].screen.status, c['cb-2'].screen.reason, c['cb-2'].dupOf], ['filtered', '학생만 낼 수 있어요. (같은 공고로 보이는 카드: 공고 cb-1)', 'cb-1'], '왜 빠졌는지 사람이 바로 읽을 수 있다');
  assert.deepEqual([c['cb-4'].screen.status, c['cb-3'].screen.status, c['cb-3'].dupOf], ['pass', 'filtered', 'cb-4']);
});

test('다시 심사: 기준이 바뀐 공모 칸의 통과 카드를 마감 가까운 것부터 하루 200장까지만 다시 보내고, 답이 올 때까지 화면에는 그대로 둔다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const { 재심사설정, 재심사감 } = await 부르기('lib/같은공고.mjs');
  const 갈래 = (value) => [{ name: '갈래', value, sourceUrl: null, quote: null }];
  const 날 = (i) => iso(Date.UTC(2027, 0, 5) + (i % 40) * 864e5).slice(0, 10);
  const 많이 = Array.from({ length: 230 }, (_, i) => 카드(`cc-${String(i).padStart(3, '0')}`, { deadline: 날(i) }));
  const 뺄것 = [카드('cx-1', { facts: 갈래('해외리드') }), 카드('cx-2', { facts: 갈래('용역') }), 카드('cx-3', { decision: { status: '보류' } }), 카드('cx-4', { deadline: '2026-12-20' }),
    카드('cx-5', { criteria: 재심사설정.contest.판 }), 카드('cx-6', { screen: { ...통과(), by: '코드' } }), 카드('cx-7', { batch: '아직 기다리는 묶음' })];
  const cards = 묶기(...많이, ...뺄것);
  const { 내용해시 } = await 부르기('lib/맞추기.mjs');
  for (const c of Object.values(cards)) { c.contentSha = 내용해시(c); c.judgedSha = c.contentSha; }
  const 감 = 재심사감(cards, 재심사설정.contest, 지금);
  assert.equal(감.length, 230, '사람이 고른 것, 지난 것, 해외 의뢰, 이미 새 기준으로 본 것은 뺀다');
  assert.deepEqual(감.map((c) => c.deadline), [...감.map((c) => c.deadline)].sort(), '마감 가까운 것부터');

  delete cards['cx-6']; delete cards['cx-7']; // 코드가 매긴 통과와 기다리는 묶음은 여느 판정 길로 간다
  const 뿌리 = await 저장된판(t, cards);
  const 돌리기 = (now) => 선별돌리기({ 뿌리, 지금: () => now, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리: path.join(뿌리, '없음.json') });
  const 상태 = () => 읽기(뿌리, 'state', 'screen.json').recheck.contest;
  let now = 지금;
  const r1 = await 돌리기(now);
  assert.equal(r1.묶음.length, 2, '새 카드의 판정을 밀어내지 않게 한 번에 두 묶음만 기다린다');
  assert.deepEqual(상태(), { day: '2026-12-25', sent: 40, left: 190 });
  assert.equal(Object.values(읽기(뿌리, 'cards', 'contest.json').cards).filter((c) => c.screen.status === 'pass').length, 235, '답을 기다리는 동안에도 화면에서 빠지지 않는다');
  let 첫답 = true;
  for (let 바퀴 = 0; 바퀴 < 8; 바퀴 += 1) {
    for (const id of 판정.기다리는묶음(뿌리)) {
      const b = 판정.묶음읽기(뿌리, id);
      assert.equal(b.rubric, 재심사설정.contest.판);
      판정답(판정, 뿌리, id, now, b.cards.map((c, i) => (첫답 && i === 0 ? 답한줄(c.id, 'filtered', null, '국내 입찰 공고예요.') : 답한줄(c.id))));
      첫답 = false;
    }
    now += 20 * 60e3;
    await 돌리기(now);
  }
  assert.deepEqual(상태(), { day: '2026-12-25', sent: 200, left: 30 }, '하루 200장에서 멈춘다');
  const c1 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.equal(c1.filter((c) => c.criteria === 재심사설정.contest.판).length, 201);
  assert.equal(c1.filter((c) => c.screen.reason === '국내 입찰 공고예요.').length, 1, '새 기준에 걸린 카드는 답이 온 뒤에 빠진다');
  now = 지금 + 864e5;
  await 돌리기(now);
  assert.deepEqual(상태(), { day: '2026-12-26', sent: 30, left: 0 }, '다음 날 나머지를 보낸다');
});

/* ── 자격 확인이 화면에 닿는 길 ───────────────────────────── */

const 자격판정 = (items) => ({ schema: 'synk-contest-eligibility-v1', items: Object.fromEntries(items.map((v) => [자격.열쇠(v.title), v])) });

test('신청할 수 없다고 확인한 공고는 화면에서 걸러짐으로 보이고, 사람이 고른 것과 이름이 비슷한 다른 부문은 그대로 둔다', async (t) => {
  const { 판만들기, 못냄읽기, 못냄찾기, 견줄제목, 못냄꼴 } = await 부르기('lib/판만들기.mjs');
  const { 못냄목록 } = await import(pathToFileURL(path.join(뿌리폴더, 'tools', '서버자동화', 'lib', '작업.mjs')).href);
  const at = iso(지금 - 2 * 864e5);
  const 앞말 = '제12회 전국 청소년과 청년이 함께 만드는 인공지능 영상 콘텐츠 창작 경진대회 본선 진출작 모집 ';
  const 판정 = 자격판정([
    { title: '전국 대학생 AI 영상 공모', status: '안 됨', by: '카본', reason: '신청자는 만 32세라 안 돼요.', quote: '국내  대학\n재학생만', checkedAt: at },
    { title: 앞말 + '학생부', status: '안 됨', by: '카본', reason: '소속이 맞지 않아요', quote: '재학생', checkedAt: at },
    { title: '근거 없는 공고', status: '안 됨', by: '카본', reason: '모름', quote: '', checkedAt: at },
    { title: '누구나 공모', status: '됨', by: '카본', reason: '', quote: '누구나', checkedAt: at },
    { title: '솔데스크 과정', status: '안 됨', by: '수동', reason: '사람이 적은 까닭', checkedAt: at },
    { title: '다시 살린', status: '됨', by: '수동', reason: '', checkedAt: at },
    { title: '2026 다시 살린 공모', status: '안 됨', by: '카본', reason: '학생만', quote: '재학생', checkedAt: at },
  ]);
  const 목록 = 못냄목록(판정);
  assert.deepEqual(목록.map((x) => x.title), ['전국 대학생 AI 영상 공모', 앞말 + '학생부', '솔데스크 과정'], '근거 구절이 없거나 사람이 된다고 한 공고는 넘기지 않는다');
  assert.doesNotMatch(JSON.stringify(목록), /32세|사람이 적은 까닭|소속이 맞지/, '신청자의 조건이 드러나는 까닭 글은 넘기지 않는다');
  assert.deepEqual(못냄목록(null), []);

  const 자리 = path.join(임시뿌리(t), '자격안됨.json');
  fs.writeFileSync(자리, JSON.stringify({ schema: 못냄꼴, generatedAt: iso(지금), items: 목록 }));
  const 못냄 = 못냄읽기(자리);
  const cards = [카드('1', { title: '전국 대학생 AI 영상 공모' }), 카드('2', { title: 앞말 + '학생부' }), 카드('3', { title: 앞말 + '일반부' }), 카드('4', { title: '[SAP] 솔데스크 과정 모집' }),
    카드('5', { title: '전국 대학생 AI 영상 공모', decision: { status: '써 볼 것', note: '', decidedAt: at } }), 카드('6', { title: '근거 없는 공고' }), 카드('7', { title: '2026 다시 살린 공모' }), 카드('8', { title: '전국 대학생 AI 영상 공모', section: 'info' })];
  const 앞 = structuredClone(cards);
  const 판 = Object.fromEntries(판만들기(cards, { now: 지금, 못냄 }).rows.map((r) => [r.id, r.screen]));
  assert.deepEqual(판['1'], { status: 'filtered', reason: '신청할 수 없는 공고예요. 공고 글: 「국내 대학 재학생만」', by: '자격 확인', at: iso(지금 - 864e5) });
  assert.deepEqual([판['2'].status, 판['3'].status, 판['4'].status, 판['4'].reason], ['filtered', 'pass', 'filtered', '직접 확인해서 뺀 공고예요.'], '앞 40자가 같아도 부문이 다르면 숨기지 않는다');
  assert.deepEqual(['5', '6', '7', '8'].map((id) => 판[id].status), ['pass', 'pass', 'pass', 'pass']);
  assert.deepEqual(cards, 앞, '카드에 적힌 판정은 바꾸지 않아 자격 답이 바뀌면 저절로 돌아온다');
  assert.equal(판만들기(cards, { now: 지금 }).rows.every((r) => r.screen.status === 'pass'), true);
  // 한 달 전에 확인한 공고가 오늘 다시 들어와도 까닭과 함께 보인다. 걸러짐을 보이는 이레는 카드의 판정이 나온 때부터 센다
  const 한달전 = { 제목: new Map([[견줄제목('다시 온 공모'), { reason: '신청할 수 없는 공고예요.', at: iso(지금 - 30 * 864e5) }]]), 조각: [] };
  const 다시온 = (날전) => 판만들기([카드('9', { title: '다시 온 공모', firstSeenAt: iso(지금 - 40 * 864e5), screen: { ...통과(), at: iso(지금 - 날전 * 864e5) } })], { now: 지금, 못냄: 한달전 }).rows.map((r) => [r.screen.status, r.screen.at]);
  assert.deepEqual([다시온(1), 다시온(8)], [[['filtered', iso(지금 - 864e5)]], []]);

  // 두 도구가 제목을 똑같이 견주는지
  for (const title of ['Ａi 영상 (2026)', '봄·여름 「공모」 #1', 앞말, 'Embarko Student Challenge', '']) assert.equal(견줄제목(title).slice(0, 40), 자격.열쇠(title), title);
  // 파일이 없거나 깨졌거나 다른 꼴이면 화면은 평소대로다
  for (const 글 of ['{깨짐', JSON.stringify({ schema: '다른 꼴', items: 목록 }), JSON.stringify({ schema: 못냄꼴, items: 'x' }), JSON.stringify({ schema: 못냄꼴, items: [null, { title: 3 }, { title: '가나다', manual: true, checkedAt: at }, ...[undefined, null, '', '오류', [at]].map((checkedAt) => ({ title: '날짜 없음', quote: 'x', checkedAt })), { title: ['날짜 없음'], quote: 'x', checkedAt: at }] })]) {
    fs.writeFileSync(자리, 글);
    for (const 제목 of ['가나다라 공모', '날짜 없음']) assert.equal(못냄찾기(못냄읽기(자리), 제목), null, 글.slice(0, 30));
  }
  assert.equal(못냄찾기(못냄읽기(path.join(자리, '없음')), '가나다'), null);
});

test('통과한 공고가 300줄을 넘어도 사람이 고른 공고와 빠진 공고의 까닭은 판에 남는다', async () => {
  const { 판만들기, 견줄제목 } = await 부르기('lib/판만들기.mjs');
  const 통과들 = Array.from({ length: 400 }, (_, i) => 카드(`통과${i}`, { deadline: i < 320 ? '2027-01-20' : '2026-12-20' }));
  const 고른 = 카드('고른것', { deadline: null, decision: { status: '써 볼 것', note: '', decidedAt: iso(지금) } });
  const 거른 = Array.from({ length: 60 }, (_, i) => 카드(`거름${i}`, { screen: 거름('국내 입찰 공고예요') }));
  const at = iso(지금 - 5 * 864e5), 못낼 = Array.from({ length: 5 }, (_, i) => 카드(`학생${i}`, { title: `학생 공모 ${i}`, screen: { ...통과(), at } }));
  const 못냄 = { 제목: new Map(못낼.map((c) => [견줄제목(c.title), { reason: '신청할 수 없는 공고예요.', at }])), 조각: [] };
  const 세기 = (cards, 덧) => { const { rows } = 판만들기([...통과들, 고른, ...cards], { now: 지금, ...덧 }); const 수 = (f) => rows.filter(f).length; return [rows.length, 수((r) => r.id === '고른것'), 수((r) => r.screen.by === '자격 확인'), 수((r) => r.screen.status === 'filtered')]; };
  assert.deepEqual(세기([...못낼, ...거른], { 못냄 }), [300, 1, 5, 40], '더 나중에 걸러진 줄이 많아도 자격 확인이 뺀 까닭이 먼저 남는다');
  assert.deepEqual(세기([], { 못냄 }), [300, 1, 0, 0], '걸러진 줄이 없으면 자리를 비워 두지 않는다');
  assert.deepEqual(세기(거른), [300, 1, 0, 0], '자격 확인을 쓰지 않는 칸은 통과한 줄이 먼저다');
  const 치운 = [...Array(320)].map((_, i) => 카드(`치움${i}`, { decision: { status: i < 300 ? '안 씀' : '써 볼 것', note: '', decidedAt: iso(지금 + 1e3) }, deadline: i < 300 ? null : '2026-12-20' }));
  assert.deepEqual(세기([...치운, ...거른], { 못냄 }), [300, 1, 0, 40], '「안 씀」과 마감이 지난 것이 아무리 쌓여도 아직 쓸 공고와 걸러진 까닭은 남는다');
  const 새줄 = (cards) => 판만들기([...통과들, ...cards], { now: 지금, 못냄 }).rows.filter((r) => r.id.startsWith('통과')).length;
  assert.deepEqual([새줄(치운), 새줄([...치운, ...거른])], [200, 160], '치운 공고가 쌓여도 새 공고의 자리가 남는다');
  assert.deepEqual(세기(거른.map((c) => ({ ...c, officialUrl: null })), { 못냄 }), [300, 1, 0, 0], '주소가 없어 줄이 되지 못하는 카드가 자리를 비워 두지 않는다');
  const 보류들 = Array.from({ length: 120 }, (_, i) => 카드(`보류${i}`, { decision: { status: '보류', note: '', decidedAt: iso(지금) } }));
  const 지난들 = Array.from({ length: 240 }, (_, i) => 카드(`지난${i}`, { deadline: '2026-12-20' }));
  assert.equal(판만들기([...보류들, ...지난들], { now: 지금, 못냄 }).rows.filter((r) => r.id.startsWith('보류')).length, 120, '새 공고가 적으면 백 줄이 넘는 고른 공고가 지난 공고보다 먼저다');
  const 긴글 = { eligibility: '가'.repeat(300), whyUs: '나'.repeat(600), summary: '다'.repeat(600) }, 길게 = (cards) => cards.map((c) => ({ ...c, ...긴글 }));
  assert.deepEqual(세기([...길게(통과들.slice(0, 320).map((c) => ({ ...c, id: `긴${c.id}` }))), ...거른], { 못냄 }).slice(1), [1, 0, 40], '글이 길어 용량이 먼저 차도 고른 공고와 걸러진 까닭은 남는다');
});

test('선별: 자동화 서버가 둔 목록을 읽어 공모 판에서만 빼고, 목록이 사라지면 다음 바퀴에 다시 보인다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const { 못냄꼴 } = await 부르기('lib/판만들기.mjs');
  const 뿌리 = await 저장된판(t, 묶기(카드('cd-1', { title: '학생 공모' }), 카드('cd-2', { title: '누구나 공모' })));
  const 못냄자리 = path.join(뿌리, '자격안됨.json');
  const 상태 = async (now) => { await 선별돌리기({ 뿌리, 지금: () => now, 설정: { sections: ['contest'] }, 근거읽기, 못냄자리 }); return Object.fromEntries(읽기(뿌리, 'outbox', 'contest.json').rows.map((r) => [r.id, r.screen.by])); };
  fs.writeFileSync(못냄자리, JSON.stringify({ schema: 못냄꼴, generatedAt: iso(지금), items: [{ title: '학생 공모', quote: '재학생만', checkedAt: iso(지금) }] }));
  assert.deepEqual(await 상태(지금), { 'cd-1': '자격 확인', 'cd-2': 'GPT' });
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards['cd-1'].screen.status, 'pass');
  fs.rmSync(못냄자리);
  assert.deepEqual(await 상태(지금 + 60e3), { 'cd-1': 'GPT', 'cd-2': 'GPT' });
});
