import test from 'node:test';
import assert from 'node:assert/strict';
import { privacyLine, SOLIO_PRIVACY, bizplanTodoItems, bizplanOneClick, bizplanHumanItems } from '../renderer/office-bizplan-model.mjs';
import { solioBizplanScene, createSolioBizplanRoom, noticeText, usedFreeLine, actText } from '../renderer/solio-bizplan-room.mjs';

const CRITS = ['문제 인식', '현실성', '신뢰성', '시장성', '수익 구조', '팀 역량', '읽기 쉬움'];
const MARKS = { '문제 인식': [3, 3], '현실성': [2, 2], '신뢰성': [1, 1], '시장성': [3, 3], '수익 구조': [2, 2], '팀 역량': [1, 2], '읽기 쉬움': [3, 3] };
const judge = (id, k) => ({ id, name: id, provider: 'claude', status: 'ok', scores: CRITS.map(crit => ({ crit, score: MARKS[crit][k], strong: false, why: crit === '신뢰성' ? '매출에 근거가 없습니다.' : '근거가 보입니다.' })), line: '', reacts: [] });
const paras = ['고객과 시장', '2025년 매출 10억 원을 달성했습니다.', '성장 전략', '앱으로 주문하면 다음 날 둡니다.', '팀', '대표가 직접 굽습니다.'].map((text, i) => ({ text, heading: i % 2 === 0 }));
function view({ status = 'ok' } = {}) {
  return {
    read: { id: '20261202T034000Z-aaaa', at: Date.parse('2026-12-02T03:40:00Z'), status, plan: { name: '그래놀라_사업계획서.docx', kind: 'docx' },
      paragraphs: paras, sections: [{ id: 1, title: '고객과 시장', head: 0, paras: [1] }, { id: 2, title: '성장 전략', head: 2, paras: [3] }, { id: 3, title: '팀', head: 4, paras: [5] }],
      notes: [
        { key: 'n0', kind: 'mismatch', para: 1, quote: '2025년 매출 10억 원을 달성했습니다.', fix: '2025년 매출은 3억 2천만 원입니다.', canReplace: true, evidence: '2025년 매출 · 320000000', why: '', choice: null },
        { key: 'n1', kind: 'unsupported', para: 3, quote: '앱으로 주문하면 다음 날 둡니다.', fix: '', canReplace: true, why: '근거가 없습니다.', choice: null },
        { key: 'n2', kind: 'unsupported', para: 5, quote: '대표가 직접 굽습니다.', fix: '대표가 굽습니다.', canReplace: false, why: '근거가 없습니다.', choice: null },
        { key: 'n3', kind: 'unsupported', para: 5, quote: '대표가 직접', fix: '', canReplace: true, why: '', choice: { kind: 'keep' } },
      ],
      items: [{ item: '성장 전략', secs: [2], thin: true, why: '새 손님을 어디서 만날지가 빠졌습니다.', asks: [{ q: '어디서?', opts: [] }] }, { item: '문제 인식', secs: [1], thin: false, why: '', asks: [] }],
      empty: [] },
    scores: { at: 1, kind: 'read', status: 'ok', criteria: CRITS, rubric: [], sum: null, prev: null, judges: [judge('opus', 0), judge('sonnet', 1)] },
    drafts: {}, saved: null,
  };
}

test('정직한 문구: 무료 심사는 SYNK 서버를 거쳐 가고 저장하지 않는다고 말한다. 개발판 구독 길의 말은 그대로다', () => {
  assert.equal(privacyLine(), SOLIO_PRIVACY);
  assert.equal(privacyLine('solio'), '솔리오의 무료 심사로 읽습니다. 계획서와 고른 자료는 SYNK 서버를 거쳐 Claude를 만든 회사로 가고, 내 구독 사용량은 쓰지 않습니다. SYNK 서버는 계획서를 저장하지 않습니다.');
  assert.match(privacyLine('claude'), /솔리오 서버로는 보내지 않습니다/);
});

test('bizplanTodoItems: 추천대로 바꾸지 않은 칸만 「한 번에 처리」 할 일 꼴로 낸다', () => {
  const items = bizplanTodoItems({ ok: true, view: view() }, Date.parse('2026-12-02T05:00:00Z'));
  assert.deepEqual(items.map(i => i.key), ['bizplan:20261202T034000Z-aaaa:n1', 'bizplan:20261202T034000Z-aaaa:n2', 'bizplan:20261202T034000Z-aaaa:i:성장 전략']);
  for (const it of items) {
    assert.equal(it.src, 'bizplan');
    assert.equal(it.where, '사업계획서');
    assert.equal(it.since, Date.parse('2026-12-02T03:40:00Z'));
    assert.ok(it.say && it.then);
    // 「AI 심사에서 보기」와, 계획서에서 직접 고치거나 보탠 뒤 누르는 끝내기 단추(검수 F5)
    assert.equal(it.acts.length, 2);
    assert.deepEqual(Object.keys(it.acts[0]).sort(), ['id', 'kind', 'label', 'run']);
    assert.equal(it.acts[1].kind, 'mark');
  }
  assert.deepEqual(items.map(i => i.acts[1].label), ['확인했어요', '고쳤어요', '채웠어요']);
  // 원클릭 방에는 물음에 답해 문단을 짓는 자리가 없어 지어 드린다고 말하지 않는다
  assert.doesNotMatch(items[2].then, /지어 드립니다/);
  assert.match(items[2].then, /계획서에 직접 보태 주세요\.$/);
  assert.equal(items[0].say, '사업계획서의 「성장 전략」 문장은 근거를 직접 확인해 주세요.');
  assert.equal(items[1].say, '사업계획서의 「팀」 문장은 Word에서 직접 고쳐야 합니다.');
  assert.equal(items[2].say, '사업계획서의 「성장 전략」 항목이 빈약합니다.');
  // 오늘 한 목록의 제목은 할 일의 이름이고 까닭은 둘째 줄이 말한다. 이 두 글에는 줄표가 없다
  assert.deepEqual(items.map(i => i.todo), ['사업계획서 「성장 전략」 문장 근거 확인하기', '사업계획서 「팀」 문장 고치기', '사업계획서 「성장 전략」 항목 보태기']);
  assert.match(items[1].todoLine, /^Word에서 직접 고쳐야 합니다\. 고친 문장: /);
  for (const it of items) assert.doesNotMatch(it.todo + it.todoLine, /[·—]/);
  assert.deepEqual(items[0].acts[0].run, { bizplan: { open: 'n1' } });
  // view만 줘도 같다. 읽지 못한 기록이면 할 일이 없다
  assert.equal(bizplanTodoItems(view()).length, 3);
  assert.deepEqual(bizplanTodoItems({ view: view({ status: 'failed' }) }), []);
  assert.deepEqual(bizplanTodoItems(null), []);
  // 같이 쓰기로 초안을 넣은 항목은 빠진다
  const v = view(); v.drafts = { '성장 전략': { text: '…' } };
  assert.equal(bizplanHumanItems(v).length, 2);
});

test('결과 한 장: 맨 위 한 문장, 표시 수, 받기 단추 아래 글, 고지', () => {
  const r = bizplanOneClick(view(), { free: { limit: 3, used: 1, left: 2 } });
  assert.deepEqual(r.head, ['✕가 나온 항목이 둘이고,', '가장 약한 항목은 신뢰성입니다.']);
  assert.equal(r.sub, '매출에 근거가 없습니다.');
  assert.deepEqual(r.tally, [['o', 6], ['t', 5], ['x', 3]]);
  assert.equal(r.lab, '심사위원 둘이 일곱 항목에 단 표시 14개');
  assert.equal(r.give.line, '고친 문장 1곳을 넣어 새 Word 파일을 원본 옆에 만듭니다. 원본은 그대로 둡니다.');
  assert.equal(r.give.detail, '회사 자료와 다른 숫자 1곳은 자료대로 바꿉니다.');
  assert.equal(r.todo.line, '직접 정할 것 셋은 오늘 할 일에 올렸습니다.');
  assert.equal(r.todo.names, '성장 전략 장의 문장, 팀 장의 문장, 성장 전략 항목. 사람이 정해야 해서 추천대로 바꾸지 않았습니다.');
  assert.equal(r.fine, '연습 심사입니다. 실제 지원사업의 결과를 미리 알려 주지 않습니다. 솔리오의 무료 심사로 읽었고, 계획서는 SYNK 서버를 거쳐 Claude를 만든 회사로 갔습니다. 무료 심사 3번 가운데 1번을 썼습니다.');
  assert.doesNotMatch(r.fine, /구독 사용량을 씁니다/);
});

test('장면: 동의 · 심사 중 · 한글 파일 · 무료 다 씀 · 결과 · 받은 뒤', () => {
  const free = { limit: 3, used: 0, left: 3 };
  const base = { ok: true, consent: null, free, busy: null, pending: null, notice: null, saved: null, view: { read: null, scores: null } };
  const empty = solioBizplanScene(base);
  assert.equal(empty.kind, 'empty');
  assert.equal(empty.freeLine, '무료 심사 3번 남음');
  assert.match(empty.drop.tell, /SYNK 서버를 거쳐 Claude를 만든 회사로 갑니다/);
  const pending = { plan: { name: '그래놀라_사업계획서.docx', size: 86000, chars: 18420 }, data: [{ name: '2025_매출장부.xlsx', size: 22000 }], skipped: [] };
  const c = solioBizplanScene({ ...base, pending }).consent;
  assert.equal(c.title, '이 두 파일을 SYNK 서버를 거쳐 Claude를 만든 회사로 보냅니다.');
  assert.deepEqual(c.path, ['이 PC', 'SYNK 서버', 'Claude를 만든 회사(Anthropic)']);
  assert.equal(c.files[0].what, '본문 글 18,420자 전부');
  assert.equal(c.files[1].what, '계획서 숫자와 겹치는 줄부터, 짧은 파일은 전부');
  assert.equal(c.promises.length, 4);
  assert.equal(solioBizplanScene({ ...base, pending, consent: { at: 1 } }).consent, undefined, '동의했으면 다시 묻지 않는다');
  const j = solioBizplanScene({ ...base, busy: { stage: 'reading', part: 2, total: 4, plan: pending.plan, data: pending.data } });
  assert.equal(j.kind, 'judging');
  assert.deepEqual(j.steps.map(s => s.state), ['done', 'now', 'wait', 'wait']);
  const locked = solioBizplanScene({ ...base, notice: { code: 'PLAN_LOCKED', names: ['계획서.doc'] } });
  assert.equal(locked.kind, 'locked');
  assert.equal(locked.head, '옛 Word 파일(.doc)은 아직 읽지 못합니다.');
  assert.match(locked.sub, /보내지 않았고, 무료 심사도 그대로입니다/);
  // PDF는 12-02부터 읽는다. 못 읽는 형식 장면이 아니다
  assert.equal(solioBizplanScene({ ...base, notice: { code: 'PLAN_LOCKED', names: ['소개.pdf'] } }).kind, 'empty');
  const used = solioBizplanScene({ ...base, free: { limit: 3, used: 3, left: 0 }, notice: { code: 'FREE_USED_UP' }, view: view() });
  assert.equal(used.kind, 'used-up');
  assert.equal(used.main.act, 'past');
  assert.equal(solioBizplanScene({ ...base, free: { limit: 3, used: 3, left: 0 }, notice: { code: 'FREE_USED_UP' }, view: view() }, { past: true }).kind, 'result');
  const r = solioBizplanScene({ ...base, view: view() });
  assert.equal(r.kind, 'result');
  assert.equal(r.give.label, '추천대로 고친 새 파일 받기');
  const saved = solioBizplanScene({ ...base, view: { ...view(), saved: { name: 'x_솔리오고침_.docx', at: 2 } }, saved: { name: 'x_솔리오고침_.docx', size: 87000, skipped: 0 } });
  assert.equal(saved.kind, 'saved');
  assert.deepEqual(saved.acts.map(a => a.act), ['open', 'reveal', 'rescore']);
  assert.equal(noticeText({ code: 'FREE_TOO_LONG', names: ['긴.docx'], chars: 62000 }), '무료 심사는 계획서 5만 자까지 받습니다. 「긴.docx」는 62,000자라 보내지 않았고, 무료 심사도 그대로입니다. 붙임 자료를 빼고 본문만 5만 자 안으로 줄여 다시 놓아 주세요.');
  // 읽는 쪽이 20만 자에서 세기를 멈춘 한글 · PDF는 넘은 선을 말한다(「0자」가 아니다)
  assert.equal(noticeText({ code: 'FREE_TOO_LONG', names: ['긴.pdf'], over: 200000 }), '무료 심사는 계획서 5만 자까지 받습니다. 「긴.pdf」는 200,000자가 넘어 세기를 멈췄고 보낸 것은 없습니다. 무료 심사도 그대로입니다. 붙임 자료를 빼고 본문만 5만 자 안으로 줄여 다시 놓아 주세요.');
});

/* 무료 심사를 썼는지(12-02 회사 서버 결정): 서버는 첫 답을 돌려준 때 1번으로 세고 공급자 쪽 실패만 되돌린다. 본체가 finish의 counted를 알림에 싣는다 */
test('알림은 무료 심사를 썼으면 쓴 사실과 남은 수를, 아니면 그대로라고 말한다', () => {
  const free = { limit: 3, used: 1, left: 2 };
  assert.equal(noticeText({ code: 'CANCELLED', counted: false }, free), '심사를 멈췄습니다. 무료 심사는 쓰지 않았습니다.');
  assert.equal(noticeText({ code: 'CANCELLED', counted: true }, free), '심사를 멈췄습니다. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 남은 무료 심사는 2번입니다.');
  assert.equal(noticeText({ code: 'NETWORK', counted: false }, free), 'SYNK 서버에 닿지 못해 심사하지 못했습니다. 인터넷 연결을 본 뒤 다시 놓아 주세요. 무료 심사는 그대로입니다.');
  assert.equal(noticeText({ code: 'NETWORK', counted: true }, free), 'SYNK 서버와 연결이 끊겨 심사를 마치지 못했습니다. 인터넷 연결을 본 뒤 다시 놓아 주세요. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 남은 무료 심사는 2번입니다.');
  assert.equal(noticeText({ code: 'TICKET', counted: true }, { limit: 3, used: 3, left: 0 }), 'SYNK 서버와 연결이 끊겨 심사를 마치지 못했습니다. 인터넷 연결을 본 뒤 다시 놓아 주세요. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 무료 심사를 모두 썼습니다.');
  assert.equal(noticeText({ code: 'JUDGES_FAILED', counted: false }), '심사위원이 답을 주지 못해 심사로 세지 않았습니다. 무료 심사는 그대로입니다.');
  assert.equal(noticeText({ code: 'JUDGES_FAILED', counted: true }, free), '심사위원이 답을 주지 못해 결과를 내지 못했습니다. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 남은 무료 심사는 2번입니다.');
  assert.match(noticeText({ code: 'READ_FAILED', counted: false }), /무료 심사는 쓰지 않았습니다\.$/);
  assert.match(noticeText({ code: 'READ_FAILED', counted: true }, free), /이미 심사가 시작돼 무료 심사 1번을 썼습니다\. 남은 무료 심사는 2번입니다\.$/);
  // 남은 수를 아직 모르면 쓴 사실만 말한다. 서버에 닿기 전에 막힌 알림(counted 없음)은 지금 문구 그대로다
  assert.equal(usedFreeLine(null), '이미 심사가 시작돼 무료 심사 1번을 썼습니다.');
  assert.equal(noticeText({ code: 'LOGIN' }), 'SYNK 로그인이 풀려 심사하지 못했습니다. 다시 로그인한 뒤 놓아 주세요. 무료 심사는 그대로입니다.');
  assert.equal(noticeText({ code: 'DAILY_LIMIT' }), '오늘은 심사를 여러 번 열어 잠시 쉽니다. 내일 다시 놓아 주세요. 무료 심사는 그대로입니다.');
  // 판의 free로 남은 수를 고른다(심사 결과 · 놓기 전 화면 모두)
  const scene = solioBizplanScene({ ok: true, consent: { at: 1 }, free, notice: { code: 'CANCELLED', counted: true }, view: {} });
  assert.equal(scene.kind, 'empty');
  assert.equal(scene.notice, '심사를 멈췄습니다. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 남은 무료 심사는 2번입니다.');
  assert.match(solioBizplanScene({ ok: true, free, notice: { code: 'CANCELLED', counted: true }, view: view() }).notice, /남은 무료 심사는 2번입니다\.$/);
});

test('마지막 무료 심사가 실패로 끝나 다 쓴 화면도 까닭과 쓴 사실을 말한다(검수 B1)', () => {
  const sc = solioBizplanScene({ ok: true, free: { limit: 3, used: 3, left: 0 }, notice: { code: 'CANCELLED', counted: true }, view: {} });
  assert.equal(sc.kind, 'used-up');
  assert.equal(sc.notice, '심사를 멈췄습니다. 이미 심사가 시작돼 무료 심사 1번을 썼습니다. 무료 심사를 모두 썼습니다.');
  assert.equal(solioBizplanScene({ ok: true, free: { limit: 3, used: 3, left: 0 }, notice: { code: 'FREE_USED_UP' }, view: {} }).notice, '');
});

test('못 읽는 파일 장면은 옛 Word만이고, 암호 걸린 Word는 놓는 자리 알림이다(검수 B4, 12-02 한글 · PDF 읽기)', () => {
  const at = names => solioBizplanScene({ ok: true, free: null, notice: { code: 'PLAN_LOCKED', names }, view: {} });
  assert.equal(at(['옛.doc']).kind, 'locked');
  assert.equal(at(['옛.doc']).head, '옛 Word 파일(.doc)은 아직 읽지 못합니다.');
  assert.equal(at(['옛.doc']).how, 'Word에서 「다른 이름으로 저장」을 눌러 Word 문서(.docx)로 저장해 놓아 주세요.');
  // 한글 · PDF는 이제 본체가 읽는다. 못 읽는 형식 장면으로 보내지 않는다
  assert.equal(at(['소개.pdf']).kind, 'empty');
  const reads = solioBizplanScene({ ok: true, free: null, view: {} }).drop.reads;
  assert.match(reads[0][1], /^Word\(\.docx\), 한글\(\.hwpx, \.hwp\), PDF/);
  assert.match(reads[1][1], /^옛 Word\(\.doc\)\./);
  const docx = at(['계획.docx']);
  assert.equal(docx.kind, 'empty');
  assert.equal(docx.notice, '「계획.docx」를 열지 못했습니다. 암호가 걸렸거나 다른 프로그램이 쓰는 중인지 봐 주세요.');
});

test('멈추기는 고르기 부름이 도는 동안에도 본체에 간다(검수 F4)', async () => {
  const calls = [];
  let release;
  const api = {
    snapshot: async () => ({ ok: true, free: null, busy: { stage: 'open', part: 0, total: 0, plan: { name: '계획.md', size: 1, chars: 10 }, data: [] } }),
    act: name => { calls.push(name); return name === 'pick' ? new Promise(r => { release = r; }) : Promise.resolve({ ok: true }); },
  };
  const room = createSolioBizplanRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open();
  const going = room.act('pick');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(room.ui.acting, 'pick');
  assert.equal(room.scene().kind, 'judging');
  await room.act('stop');
  assert.deepEqual(calls, ['pick', 'stop']);
  assert.equal(room.ui.acting, 'pick', '멈춤이 고르기 부름의 표시를 지우지 않는다');
  release({ ok: false, code: 'CANCELLED' });
  await going;
  room.close();
});

test('받기가 실패하면 까닭이 눈에 보이는 알림 줄에도 선다(검수 F3)', async () => {
  let saveRes = { ok: false, code: 'PLAN_CHANGED' };
  const api = { snapshot: async () => ({ ok: true, consent: { at: 1 }, free: { limit: 3, used: 1, left: 2 }, view: view() }), act: async name => (name === 'save' ? saveRes : { ok: true }) };
  const room = createSolioBizplanRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(room.scene().kind, 'result');
  assert.equal(room.scene().notice, '');
  await room.act('save');
  assert.equal(room.scene().notice, '계획서가 심사한 뒤에 바뀌었습니다. 바뀐 파일을 다시 놓으면 그 판으로 심사합니다.');
  await room.act('preview');
  assert.match(room.scene().notice, /바뀌었습니다/, '보기만 바꾸는 동작은 알림을 지우지 않는다');
  saveRes = { ok: false, code: 'OPEN' };
  await room.act('save');
  assert.equal(room.scene().notice, '고친 파일을 열지 못했습니다. 파일을 옮기거나 지우지 않았는지 봐 주세요.');
  saveRes = { ok: true };
  await room.act('save');
  assert.equal(room.scene().notice, '', '다음 동작이 되면 알림이 걷힌다');
  room.close();
});

test('한글 · PDF를 읽다 막힌 까닭을 파일 이름과 함께 말하고, 받기 · 고르기의 NOT_FOUND는 심사 기록을 말한다(다시 검수)', () => {
  assert.equal(noticeText({ code: 'PDF_SCANNED', names: ['계획서.pdf'] }), '「계획서.pdf」는 종이를 스캔한 PDF라 글을 읽지 못했습니다. 글이 든 원본(Word나 한글 파일)을 놓아 주세요. 보낸 것은 없습니다.');
  assert.equal(noticeText({ code: 'HWPX_ENCRYPTED', names: ['계획.hwpx'] }), '「계획.hwpx」에 암호가 걸려 열지 못했습니다. 암호를 풀고 다시 저장한 뒤 놓아 주세요. 보낸 것은 없습니다.');
  assert.equal(noticeText({ code: 'HWP_DISTRIBUTION', names: ['양식.hwp'] }), '「양식.hwp」는 배포용 문서라 글을 꺼내지 못했습니다. 배포용으로 저장하기 전의 원본 파일을 놓아 주세요. 보낸 것은 없습니다.');
  assert.equal(noticeText({ code: 'HWP_INVALID', names: ['계획.hwp'] }), '「계획.hwp」를 읽지 못했습니다. 파일이 깨졌거나 낯선 방식으로 저장됐을 수 있습니다. 한글이나 Word에서 다시 저장한 뒤 놓아 주세요. 보낸 것은 없습니다.');
  assert.equal(actText('PLAN_READ_ONLY', 'save'), '한글(.hwp) 파일, PDF, 서명된 문서에는 고친 문장을 바로 넣지 못합니다. 아래 「직접 정할 것」에 모은 고친 문장을 원본 파일에 직접 옮겨 주세요.');
  assert.doesNotMatch(actText('PLAN_READ_ONLY', 'save'), /미리 보기/);
  assert.equal(actText('NOT_FOUND', 'save'), '심사 결과를 찾지 못했습니다. 계획서를 다시 놓아 주세요.');
  assert.equal(actText('NOT_FOUND', 'open'), '고친 파일을 찾지 못했습니다. 「추천대로 고친 새 파일 받기」로 다시 받아 주세요.');
});

test('한글(.hwp) · PDF 결과 한 장은 받기 단추 대신 직접 옮길 곳을 말하고, 직접 정할 것은 그 파일을 고칠 프로그램을 가리킨다', () => {
  const at = (kind, name) => {
    const v = view();
    v.read.plan = { name, kind, canSaveCopy: !['pdf', 'hwp'].includes(kind), samePlan: true };
    v.read.notes = v.read.notes.map(n => ({ ...n, canReplace: ['pdf', 'hwp'].includes(kind) ? false : n.canReplace }));
    return solioBizplanScene({ ok: true, free: { limit: 3, used: 1, left: 2 }, view: v });
  };
  const pdf = at('pdf', '계획서.pdf');
  assert.equal(pdf.kind, 'result');
  assert.equal(pdf.give.none, 'PDF에는 고친 문장을 바로 넣지 못해 새 파일을 만들지 않습니다. 고칠 문장은 아래 「직접 정할 것」에 모았습니다.');
  assert.ok(pdf.todo.items.some(i => i.say === '사업계획서의 「고객과 시장」 문장은 PDF를 만든 원본 파일에서 직접 고쳐야 합니다.'));
  const hwp = at('hwp', '계획서.hwp');
  assert.equal(hwp.give.none, '한글(.hwp) 파일에는 고친 문장을 바로 넣지 못해 새 파일을 만들지 않습니다. 고칠 문장은 아래 「직접 정할 것」에 모았습니다.');
  assert.ok(hwp.todo.items.some(i => /한글에서 직접 고쳐야 합니다\.$/.test(i.say)));
  // 바꿔 넣지 못하는 문장은 방에서 원래 문장과 고친 문장 전문을 두 줄로 보인다(80자에서 자르지 않는다, 검수 F1)
  const long = (() => {
    const v = view();
    v.read.plan = { name: '계획서.pdf', kind: 'pdf', canSaveCopy: false, samePlan: true };
    const fix = '2025년 매출은 온라인 정기 배송 1억 9천만 원과 동네 매장 판매 1억 3천만 원을 더해 모두 3억 2천만 원이며, 매달 말일에 매출 장부와 통장 내역을 맞춰 확인합니다.';
    v.read.notes = v.read.notes.map((n, i) => ({ ...n, canReplace: false, fix: i === 0 ? fix : n.fix }));
    return { sc: solioBizplanScene({ ok: true, free: null, view: v }, { human: true }), fix };
  })();
  const row = long.sc.todo.items.find(i => i.key === 'n0');
  assert.equal(row.say, '사업계획서의 「고객과 시장」 문장은 PDF를 만든 원본 파일에서 직접 고쳐야 합니다.');
  assert.equal(row.from, '2025년 매출 10억 원을 달성했습니다.');
  assert.equal(row.to, long.fix);
  assert.ok(long.fix.length > 80);
  // .hwpx는 고친 문장을 넣은 새 한글 파일을 만든다
  assert.match(at('hwpx', '계획서.hwpx').give.line, /새 한글 파일을 원본 옆에 만듭니다/);
});

test('심사 중 멈추기 옆 글은 첫 답을 받기 전과 뒤를 가른다', () => {
  const busy = { stage: 'reading', part: 1, total: 4, plan: { name: '계획.docx', size: 1, chars: 10 }, data: [] };
  assert.equal(solioBizplanScene({ ok: true, free: null, busy }).stop.note, '지금 멈추면 무료 심사는 쓰지 않습니다');
  assert.equal(solioBizplanScene({ ok: true, free: null, busy: { ...busy, answered: true } }).stop.note, '이미 심사가 시작돼 멈춰도 무료 심사 1번을 씁니다');
});

test('방: 동의하고 심사받기와 끌어 놓기는 본체 동작으로 간다', async () => {
  const calls = [];
  const pending = { plan: { name: '계획.md', size: 1, chars: 10 }, data: [], dataSignature: 'none', reconsent: false };
  const api = { snapshot: async () => ({ ok: true, free: null, view: {}, pending }), act: async (...a) => { calls.push(a); return { ok: true }; }, dropFiles: async f => { calls.push(['drop', f]); return { ok: true }; } };
  const room = createSolioBizplanRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open();
  await room.refresh();
  await room.act('consent');
  await room.act('choose', 'n0|keep');
  await room.drop(['file']);
  await room.act('settings');
  // 동의에는 화면에 띄운 목록의 지문이 함께 간다(2차 검수 GB1)
  assert.deepEqual(calls, [['consent', { dataSignature: 'none' }], ['choose', { key: 'n0', kind: 'keep' }], ['drop', ['file']]]);
  assert.equal(room.ui.settings, true);
  // 「심사 설정」 단추가 연 서랍의 제목(과 접근성 이름)도 「심사 설정」이다. 앱 공용 설정과 헷갈리지 않는다(GPT 2차 검수 GA9)
  assert.equal(room.scene().settings?.title, '심사 설정');
  room.close();
});

/* 본체가 까닭을 남기지 않고 돌려보낸 누름도 조용히 지나가지 않는다(2026-12-26). 동의 창이 알림 줄을 덮으므로 동의의 까닭은 그 창 안에 선다 */
test('방: 동의나 놓기가 까닭 없이 막히면 그 자리에서 말하고, 본체가 까닭을 남겼으면 그 까닭을 둔다', async () => {
  const pending = { plan: { name: '계획.md', size: 1, chars: 10 }, data: [], dataSignature: 'none', reconsent: false };
  const box = { snap: { ok: true, free: null, consent: null, view: {}, pending }, code: 'VALUE' };
  const api = { snapshot: async () => box.snap, act: async () => ({ ok: false, code: box.code }), dropFiles: async () => ({ ok: false, code: box.code }) };
  const room = createSolioBizplanRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open(); await room.refresh();
  assert.equal(room.scene().consent.why, '', '누르기 전에는 말하지 않는다');
  await room.act('consent');
  assert.equal(room.scene().consent.why, '심사를 시작하지 못했습니다. 계획서를 다시 놓아 주세요. 보낸 것은 없습니다.');
  assert.equal(room.scene().live, room.scene().consent.why, '화면을 읽어 주는 이에게도 간다');
  await room.act('cancel');
  assert.deepEqual([room.scene().consent.why, room.scene().live], ['', ''], '다른 것을 누르면 걷힌다. 화면을 읽어 주는 글도 함께 걷힌다');
  // 놓은 파일을 다리가 읽지 못했다: 본체는 모르는 일이라 알림이 없다
  box.snap = { ok: true, free: null, view: {} }; box.code = 'PLAN_FORMAT';
  await room.drop(['x']);
  assert.match(room.scene().notice, /^계획서는 Word\(\.docx\), 한글/);
  // 다시 놓으면 앞의 까닭은 그 자리에서 걷힌다
  const again = room.drop(['x']);
  assert.deepEqual([room.scene().notice, room.scene().live], ['', '']);
  await again;
  // 결과를 보던 때도 같다
  box.snap = { ok: true, free: null, view: view() };
  await room.drop(['x']);
  assert.deepEqual([room.scene().kind, /^계획서는 Word/.test(room.scene().notice)], ['result', true]);
  // 본체가 까닭을 남겼으면(파일 이름이 든다) 그 말을 그대로 둔다. 그만둔 것은 말하지 않는다
  box.snap = { ok: true, free: null, view: {}, notice: { code: 'PLAN_EMPTY', names: ['빈 글.md'] } }; box.code = 'PLAN_EMPTY';
  await room.drop(['x']);
  assert.match(room.scene().notice, /^「빈 글\.md」 본문에서/);
  box.snap = { ok: true, free: null, view: {} }; box.code = 'CANCELLED';
  await room.act('pick');
  assert.equal(room.scene().notice, '');
  // 무료를 다 쓴 화면은 제 머리글로 말한다
  box.snap = { ok: true, free: { limit: 3, used: 3, left: 0 }, view: {}, notice: { code: 'FREE_USED_UP' } }; box.code = 'FREE_USED_UP';
  await room.drop(['x']);
  assert.deepEqual([room.scene().kind, room.scene().notice], ['used-up', '']);
  room.close();
});

test('방: 동의하는 사이 목록이 바뀌어 STALE_CONSENT가 오면 새 목록으로 다시 묻고 까닭을 알림 줄에 둔다(2차 검수 GB1)', async () => {
  const plan = { name: '계획.md', size: 1, chars: 10 };
  let pending = { plan, data: [], dataSignature: 'none', reconsent: false };
  const calls = [];
  const api = {
    snapshot: async () => ({ ok: true, free: null, consent: null, view: {}, pending }),
    act: async (...a) => { calls.push(a); if (a[0] === 'consent' && a[1]?.dataSignature !== pending.dataSignature) return { ok: false, code: 'STALE_CONSENT' }; return { ok: true }; },
  };
  const room = createSolioBizplanRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open();
  await room.refresh();
  assert.deepEqual(room.scene().consent.files.map(f => f.name), ['계획.md']);
  // 화면은 옛 목록을 띄운 채인데, 본체에는 그사이 회사 자료가 붙은 새 목록이 놓였다
  pending = { plan, data: [{ name: '매출장부.csv', size: 20 }], dataSignature: 'a'.repeat(64), reconsent: false };
  await room.act('consent');
  assert.deepEqual(calls, [['consent', { dataSignature: 'none' }]]);
  const sc = room.scene();
  assert.deepEqual(sc.consent.files.map(f => f.name), ['계획.md', '매출장부.csv'], '새 목록 전부를 다시 보인다');
  assert.match(sc.notice, /놓은 파일이 바뀌었습니다/);
  assert.equal(sc.consent.why, sc.notice, '알림 줄은 동의 창에 덮이므로 창 안에서도 말한다');
  room.close();
});
