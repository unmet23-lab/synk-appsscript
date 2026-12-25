'use strict';
// 공모 마감 직전 멈춘 작업 감시 시험(2026-11-20, 유호님 「다섯 개 다 해」 가운데 첫째).
const test = require('node:test');
const assert = require('node:assert');
const 감시 = require('../tools/공모멈춤감시.js');

const A = 'local_aaaaaaaa-0000-0000-0000-000000000001';
const B = 'local_bbbbbbbb-0000-0000-0000-000000000002';
const 현황 = { items: [
  { id: '1', name: '가 공모', stage: '준비 중', deadline: '2026-11-21T23:59', owner_session: A },
  { id: '2', name: '나 공모', stage: '제작 중', deadline: '2026-11-21T09:00', owner_session: [B] },
  { id: '3', name: '다 공모', stage: '준비 중', deadline: '2026-11-30T23:59', owner_session: A },
  { id: '4', name: '라 공모', stage: '결과 기다림', deadline: '2026-11-21T23:59' },
  { id: '5', name: '마 공모', stage: '준비 중', deadline: '2026-11-21T06:00' },
] };
const 지금 = new Date('2026-11-20T21:00:00+09:00');

test('마감 시각은 시간대가 없으면 한국 시각, 날짜만 있으면 그날 23:59다', () => {
  assert.strictEqual(감시.마감시각('2026-11-23T23:59'), Date.parse('2026-11-23T23:59+09:00'));
  assert.strictEqual(감시.마감시각('2026-11-30'), Date.parse('2026-11-30T23:59+09:00'));
  assert.ok(Number.isNaN(감시.마감시각('미정')));
});

test('준비 중 · 제작 중이고 7일 안쪽인 공고만 보고, 문턱은 12시간 안쪽 60분 · 48시간 안쪽 120분 · 그 밖 720분이다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  assert.deepStrictEqual(볼.map(x => x.이름), ['마 공모', '나 공모', '가 공모']);
  const 멀리 = 감시.볼것({ items: [{ id: '6', name: '바 공모', stage: '제작 중', deadline: '2026-11-25T23:59', owner_session: A }] }, 지금);
  assert.strictEqual(멀리[0].문턱분, 720);
  assert.strictEqual(감시.볼것({ items: [{ id: '7', name: '사 공모', stage: '제작 중', deadline: '2026-11-28T23:59' }] }, 지금).length, 0, '7일 밖은 보지 않는다');
  assert.strictEqual(볼.find(x => x.이름 === '나 공모').문턱분, 60);
  assert.strictEqual(볼.find(x => x.이름 === '가 공모').문턱분, 120);
});

test('쉬는 세션의 끝글이 문턱 넘게 그대로면 깨우고, 깨운 뒤에는 문턱 동안 다시 깨우지 않는다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  const 상태 = { sessions: {} };
  const 본 = [{ session_id: B, 상태: 'idle', 끝글: '굽기를 걸었다. 받으면 확인한다.', 판단: '멈춤' }];
  assert.strictEqual(감시.판정(상태, 본, 볼, 지금)[0].할일, '기다리기', '처음 본 글은 잰다');
  const 한시간뒤 = new Date(+지금 + 61 * 6e4);
  assert.strictEqual(감시.판정(상태, 본, 볼, 한시간뒤)[0].할일, '깨우기');
  상태.sessions[B].깨운때 = 한시간뒤.toISOString();
  assert.strictEqual(감시.판정(상태, 본, 볼, new Date(+한시간뒤 + 30 * 6e4))[0].할일, '기다리기');
  // 글이 바뀌면 다시 잰다.
  const 바뀜 = [{ ...본[0], 끝글: '받았다. 다음 컷을 굽는다.' }];
  assert.strictEqual(감시.판정(상태, 바뀜, 볼, new Date(+한시간뒤 + 90 * 6e4))[0].할일, '기다리기');
});

test('유호님 답을 기다리면 알리고, 일하는 중이면 기다린다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  const 상태 = { sessions: {} };
  const 본 = [{ session_id: A, 상태: 'idle', 끝글: '제출 단추 앞입니다. 내도 될까요?', 판단: '답기다림' }];
  감시.판정(상태, 본, 볼, 지금);
  const r = 감시.판정(상태, 본, 볼, new Date(+지금 + 121 * 6e4));
  assert.strictEqual(r[0].할일, '알리기');
  assert.deepStrictEqual(r[0].공고, ['가 공모'], '48시간 밖 공고는 넣지 않는다');
  const 일함 = 감시.판정({ sessions: {} }, [{ session_id: A, 상태: 'running', 끝글: 'x', 판단: '일함' }], 볼, 지금);
  assert.strictEqual(일함[0].할일, '기다리기');
});

test('주인 세션이 없고 24시간 안쪽이면 알린다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  const r = 감시.판정({ sessions: {} }, [], 볼, 지금);
  assert.deepStrictEqual(r.map(x => [x.할일, x.공고[0]]), [['알리기', '마 공모']]);
});

test('사용 한도로 멈춘 세션은 깨우지 않고 알린다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  const 상태 = { sessions: {} };
  const 본 = [{ session_id: B, 상태: 'idle', 끝글: "You've hit your Fable limit · resets Nov 26, 9pm", 판단: '한도' }];
  감시.판정(상태, 본, 볼, 지금);
  const r = 감시.판정(상태, 본, 볼, new Date(+지금 + 61 * 6e4));
  assert.strictEqual(r[0].할일, '알리기');
  assert.match(r[0].까닭, /사용 한도/);
});

// 주인 없는 급한 공고(2026-11-23, 유호님 「이거 왜 체크가 자동으로 안되지?」 → 「지금 고쳐」).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 열린 = [
  { id: 'c1', 이름: '세라믹', 전체이름: '세라믹 AI 영상 공모전', 값: 'AI 영상', 마감: '2026-11-23', 마감글: '2026-11-23 17:00 KST', 자격: '됨', 주소: 'https://example.org/c1', 공고조건: { 상금합계만원: 600, 작품수상한: 1 } },
  { id: 'c2', 이름: '광명역', 값: 'AI 영상', 마감: '2026-11-24', 마감글: '2026-11-24 18:00 KST', 자격: '됨' },
  { id: 'c3', 이름: '서울 숏폼', 값: 'AI 영상', 마감: '2026-11-27', 마감글: '2026-11-27', 자격: '확인 필요', AI허용: '조건부 허용' },
  { id: 'c4', 이름: '식중독', 값: '영상', 마감: '2026-11-23', 마감글: '2026-11-23 23:59 KST', 자격: '됨' },
  { id: 'c5', 이름: '먼 공모', 값: 'AI 영상', 마감: '2026-12-10', 마감글: '2026-12-10', 자격: '됨' },
  { id: 'c6', 이름: '지난 공모', 값: 'AI 영상', 마감: '2026-11-23', 마감글: '2026-11-23 05:00 KST', 자격: '됨' },
];
const 새벽 = new Date('2026-11-23T06:00:00+09:00');

test('급한 공고: AI 영상이고 마감 7일 안쪽인 것만, 마감 시각 순으로, 7일 · 3일 · 1일 단계를 단다', () => {
  const r = 감시.급한공고(열린, { sessions: {} }, 새벽);
  assert.deepStrictEqual(r.map(x => [x.id, x.단계]), [['c1', '1일'], ['c2', '3일'], ['c3', '7일']]);
  assert.strictEqual(r[0].마감시각, '2026-11-23T08:00:00.000Z', '마감글의 17:00을 쓴다');
  assert.strictEqual(r[2].마감시각, '2026-11-27T14:59:00.000Z', '시각이 없으면 그날 23:59');
  assert.ok(r[2].AI조건부);
});

test('급한 공고: 같은 단계는 한 번만, 더 급한 단계에 들어서면 다시 낸다', () => {
  const 상태 = { sessions: { '급한공고:c1': { 알린단계: '1일' }, '급한공고:c2': { 알린단계: '7일' }, '급한공고:c3': { 알린단계: '7일' } } };
  assert.deepStrictEqual(감시.급한공고(열린, 상태, 새벽).map(x => [x.id, x.단계]), [['c2', '3일']]);
  const 다음날 = new Date('2026-11-24T00:00:00+09:00');
  상태.sessions['급한공고:c2'].알린단계 = '3일';
  assert.deepStrictEqual(감시.급한공고(열린, 상태, 다음날).map(x => [x.id, x.단계]), [['c2', '1일']]);
});

test('급한 공고 글: 건수, 마감 · 남은 시간, 상금 · 작품 수 · 조건, 열두 건 넘으면 지도로 넘긴다', () => {
  const r = 감시.급한공고(열린, { sessions: {} }, 새벽);
  const 글 = 감시.급한글(r, 'https://claude.ai/artifact/map');
  assert.match(글, /AI 영상 공모가 3건 있습니다/);
  assert.match(글, /11-23\(월\) 17:00 마감 · 11시간 남음/);
  assert.match(글, /세라믹 AI 영상 공모전 \(총상금 600만 원, 1인 1작품\)/);
  assert.match(글, /서울 숏폼 \(AI는 조건부 허용이라 조건 확인 필요, 자격 확인 필요\)/);
  assert.match(글, /공모 지도: https:\/\/claude\.ai\/artifact\/map/);
  const 많음 = Array.from({ length: 14 }, (_, i) => ({ ...r[1], id: 'm' + i, 이름: '공모 ' + i }));
  assert.match(감시.급한글(많음), /나머지 2건은 공모 지도에 있습니다/);
  // 이름과 주소가 길어도 텔레그램이 자르는 3,900자를 넘기지 않아, 몇 건이 남았는지와 지도 주소까지 간다
  const 긴글 = 감시.급한글(많음.map(x => ({ ...x, 이름: x.이름 + ' 긴 이름'.repeat(40), 주소: 'https://example.org/' + 'x'.repeat(200) })), 'https://claude.ai/artifact/map');
  assert.ok(긴글.length < 3900, String(긴글.length));
  assert.strictEqual(긴글.split('• ').length - 1 + Number(긴글.match(/나머지 (\d+)건/)[1]), 14);
  assert.match(긴글, /artifact\/map/);
});

test('알리기 가운데 마감 48시간 안쪽과 주인 없는 공고는 텔레그램으로도 보낸다', () => {
  const 볼 = 감시.볼것(현황, 지금);
  const 상태 = { sessions: {} };
  const 본 = [{ session_id: A, 상태: 'idle', 끝글: '회원가입은 유호님이 하셔야 합니다.', 판단: '답기다림' }];
  감시.판정(상태, 본, 볼, 지금);
  const r = 감시.판정(상태, 본, 볼, new Date(+지금 + 121 * 6e4));
  assert.strictEqual(r.find(x => x.session_id === A).텔레그램, true);
  assert.strictEqual(r.find(x => x.session_id.startsWith('주인없음:')).텔레그램, true);
  const 멀리 = 감시.볼것({ items: [{ id: '9', name: '먼 공모', stage: '준비 중', deadline: '2026-11-26T23:59', owner_session: A }] }, 지금);
  const s2 = { sessions: {} };
  감시.판정(s2, 본, 멀리, 지금);
  assert.strictEqual(감시.판정(s2, 본, 멀리, new Date(+지금 + 721 * 6e4))[0].텔레그램, false);
});

test('명령줄 --급한공고알림: 한 통 보내고 알린 단계를 적어, 다음 회차에는 다시 보내지 않는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '공모멈춤-'));
  const 보낸곳 = path.join(폴더, '텔레그램');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, '신청현황.json'), JSON.stringify({ items: [{ id: 'k', name: '경산 AI 공모전', stage: '준비 중', deadline: '2026-11-23T23:59', owner_session: A }] }));
  fs.writeFileSync(path.join(폴더, '통합목록.json'), JSON.stringify({ items: [
    { id: 'k', title: '경산 AI 공모전', calendar_20261110: { end: '2026-11-23' }, ai_video: { value: 'AI 영상' } },
    { id: 'n', title: '국세청 장려금 숏폼 AI 공모전', calendar_20261110: { end: '2026-11-25' }, ai_video: { value: 'AI 영상' }, latest_review: { url: 'https://example.org/n' } },
    { id: 'v', title: '그냥 영상 공모전', calendar_20261110: { end: '2026-11-24' }, ai_video: { value: '영상' } },
  ] }));
  fs.writeFileSync(path.join(폴더, '공모지도.json'), JSON.stringify({ artifact_url: 'https://claude.ai/artifact/map' }));
  const 돌림 = () => {
    const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
    process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
    const 찍음 = []; const 원래 = console.log; console.log = (s) => 찍음.push(String(s));
    try { return { code: 감시.main(['--급한공고알림', '--보관함', 폴더, '--지금', '2026-11-23T09:17:00+09:00']), out: 찍음.join('\n') }; }
    finally { console.log = 원래; if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; }
  };
  const 첫 = 돌림();
  assert.strictEqual(첫.code, 0, 첫.out);
  const 통 = fs.readdirSync(보낸곳);
  assert.strictEqual(통.length, 1);
  const 글 = fs.readFileSync(path.join(보낸곳, 통[0]), 'utf8');
  assert.match(글, /국세청 장려금 숏폼 AI 공모전/);
  assert.doesNotMatch(글, /경산/, '신청현황에 있는 공모는 알리지 않는다');
  assert.doesNotMatch(글, /그냥 영상/, 'AI 허용을 모르는 영상 공모는 알리지 않는다');
  const 상태 = JSON.parse(fs.readFileSync(path.join(폴더, '멈춤감시.json'), 'utf8'));
  assert.strictEqual(상태.sessions['급한공고:n'].알린단계, '3일');
  const 둘째 = 돌림();
  assert.match(둘째.out, /"보냄":0/);
  assert.strictEqual(fs.readdirSync(보낸곳).length, 1);
});

test('급한 공고는 하루 한 통: 아침 9시 뒤 첫 회차에 모두 보내고, 다음 날 낮 12시 전에 닫히는 새 공고만 한 번 더 보낸다', () => {
  const 때 = (글) => new Date(`2026-12-26T${글}:00+09:00`);
  const 공고 = (id, 마감) => ({ id, 마감시각: new Date(마감).toISOString() });
  const 먼 = 공고('먼', '2026-12-28T18:00:00+09:00'), 급 = 공고('급', '2026-12-27T11:59:00+09:00');
  const 앞날 = { sessions: { 급한공고통: { 아침: '2026-12-25', 덧: '2026-12-25' } } };
  assert.deepStrictEqual(감시.오늘보낼것([먼, 급], 앞날, 때('00:05')), { 보낼: [], 칸: null }, '밤에는 보내지 않는다');
  assert.deepStrictEqual(감시.오늘보낼것([먼, 급], 앞날, 때('08:35')).보낼, []);
  assert.deepStrictEqual(감시.오늘보낼것([먼, 급], 앞날, 때('09:05')), { 보낼: [먼, 급], 칸: { 아침: '2026-12-26' } });
  assert.deepStrictEqual(감시.오늘보낼것([], 앞날, 때('09:05')), { 보낼: [], 칸: { 아침: '2026-12-26' } }, '보낼 것이 없어도 그날 아침 몫은 끝난 것이다');
  const 아침뒤 = { sessions: { 급한공고통: { 아침: '2026-12-26', 덧: '2026-12-25' } } };
  assert.deepStrictEqual(감시.오늘보낼것([먼], 아침뒤, 때('14:05')), { 보낼: [], 칸: null }, '다음 날 아침 통에 실어도 늦지 않다');
  assert.deepStrictEqual(감시.오늘보낼것([먼, 급], 아침뒤, 때('14:05')), { 보낼: [급], 칸: { 덧: '2026-12-26' } });
  const 두통뒤 = { sessions: { 급한공고통: { 아침: '2026-12-26', 덧: '2026-12-26' } } };
  assert.deepStrictEqual(감시.오늘보낼것([급], 두통뒤, 때('20:05')), { 보낼: [], 칸: null }, '하루에 두 통을 넘지 않는다');
});

/** 명령줄을 시험 보관함에서 돌린다 → { code, r(찍은 JSON), 통수() } */
function 명령판(t, 이름, 파일들) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 이름 + '-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 쓰기 = (파일, 값) => { fs.mkdirSync(path.dirname(path.join(폴더, 파일)), { recursive: true }); fs.writeFileSync(path.join(폴더, 파일), typeof 값 === 'string' ? 값 : JSON.stringify(값)); };
  for (const [파일, 값] of Object.entries(파일들)) 쓰기(파일, 값);
  const 보낸곳 = path.join(폴더, '텔레그램');
  const 돌림 = (지금, ...인자) => {
    const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
    process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
    const 찍음 = []; const 원래 = console.log; console.log = (s) => 찍음.push(String(s));
    try { const code = 감시.main([...인자, '--보관함', 폴더, '--지금', 지금]); return { code, r: JSON.parse(찍음.join('\n')) }; }
    finally { console.log = 원래; if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; }
  };
  const 통들 = () => (fs.existsSync(보낸곳) && fs.statSync(보낸곳).isDirectory() ? fs.readdirSync(보낸곳).map((n) => fs.readFileSync(path.join(보낸곳, n), 'utf8')) : []);
  return { 폴더, 쓰기, 돌림, 통들, 보낸곳, 상태: () => JSON.parse(fs.readFileSync(path.join(폴더, '멈춤감시.json'), 'utf8')).sessions };
}
const 영상공고 = (id, end) => ({ id, title: `${id} AI 영상 공모전`, calendar_20261110: { end }, ai_video: { value: 'AI 영상' }, latest_review: { url: `https://example.org/${id}` } });

test('명령줄 --알림회차: 낮에 찾은 공고는 다음 날 아침 통에 싣고, 보내지 못한 아침 통은 다음 회차가 다시 보낸다', (t) => {
  const 판 = 명령판(t, '공모하루한통', { '신청현황.json': { items: [] }, '통합목록.json': { items: [영상공고('가', '2026-12-28')] } });
  assert.strictEqual(판.돌림('2026-12-26T00:05:00+09:00', '--알림회차').r.급한공고.보냄, 0);
  // 보낼 자리가 파일이라 텔레그램이 실패한다
  fs.writeFileSync(판.보낸곳, '막힘');
  const 실패 = 판.돌림('2026-12-26T09:05:00+09:00', '--알림회차');
  assert.strictEqual(실패.code, 1);
  assert.ok(실패.r.급한공고.오류);
  fs.rmSync(판.보낸곳);
  assert.strictEqual(판.돌림('2026-12-26T09:35:00+09:00', '--알림회차').r.급한공고.보냄, 1);
  판.쓰기('통합목록.json', { items: [영상공고('가', '2026-12-28'), 영상공고('나', '2026-12-29')] });
  assert.deepStrictEqual(판.돌림('2026-12-26T14:05:00+09:00', '--알림회차').r.급한공고, { 보냄: 0, 기다림: 1 });
  assert.strictEqual(판.돌림('2026-12-27T00:05:00+09:00', '--알림회차').r.급한공고.보냄, 0, '자정에 새 단계에 들어도 아침까지 기다린다');
  assert.strictEqual(판.돌림('2026-12-27T09:05:00+09:00', '--알림회차').r.급한공고.보냄, 1);
  assert.strictEqual(판.통들().length, 2);
  assert.match(판.통들()[1], /나 AI 영상 공모전/);
});

test('내일 오전에 닫히는 공고는 아침 통에 마지막 단계로 싣고, 하루 한 번 남은 통은 낮에 새로 찾은 공고에 쓴다', (t) => {
  const 오전 = { ...영상공고('오전', '2026-12-27'), grok_20261117: { deadline_text: '2026-12-27 10:00 KST' } };
  const 판 = 명령판(t, '공모덧통', { '신청현황.json': { items: [] }, '통합목록.json': { items: [오전] } });
  const 보냄 = (때) => 판.돌림(`2026-12-${때}:00+09:00`, '--알림회차').r.급한공고.보냄;
  assert.deepStrictEqual(['25T09:05', '26T09:05', '26T10:05'].map(보냄), [1, 1, 0], '한 시간 뒤 하루 안쪽에 들어도 또 보내지 않는다');
  판.쓰기('통합목록.json', { items: [오전, 영상공고('새로', '2026-12-26')] });
  assert.deepStrictEqual(['26T14:05', '26T14:35', '27T09:05'].map(보냄), [1, 0, 0]);
  assert.deepStrictEqual(['오전 AI', '새로 AI'].map((이름) => 판.통들().filter((글) => 글.includes(이름)).length), [2, 1]);
});

test('같은 공고를 다룬 다른 글이 앞서도 이미 알린 단계는 다시 알리지 않는다', (t) => {
  const 글 = (id, title, url) => ({ ...영상공고(id, '2026-12-31'), title, latest_review: { url } });
  const 모음 = 글('모음글', '경산 삼성현 미디어 AI 영상 공모전', 'https://www.wevity.com/?ix=1001'), 공식 = 글('공식글', '2026 경산 삼성현 미디어 AI 영상 공모전', 'https://city.example.kr/notice/5');
  const 판 = 명령판(t, '공모같은글', { '신청현황.json': { items: [] }, '통합목록.json': { items: [모음] } });
  const 보냄 = (날) => 판.돌림(`2026-12-${날}T09:05:00+09:00`, '--알림회차').r.급한공고.보냄;
  assert.strictEqual(보냄(26), 1);
  판.쓰기('통합목록.json', { items: [모음, 공식] });
  assert.deepStrictEqual([보냄(27), 보냄(29)], [0, 1], '공식 공고가 앞서도 7일 단계는 이미 알렸고, 3일 단계는 한 번 알린다');
  판.쓰기('통합목록.json', { items: [모음] });
  assert.strictEqual(보냄(30), 0, '공식 공고로 알린 3일 단계를 모음 글로 또 알리지 않는다');
});

test('한 장으로 묶인 다른 공모와 마감이 늘어난 공고는 제 마감에 맞춰 알리고, 하루 다르게 적힌 마감은 또 알리지 않는다', (t) => {
  const 글 = (id, title, 마감) => ({ ...영상공고(id, 마감), title, latest_review: { url: 'https://scene.example.com/competition' } });
  const 실사 = 글('실사', '실사 숏드라마 AI 공모전', '2026-12-31'), 판타지 = (마감) => 글('판타지', '로맨스판타지 숏드라마 AI 공모전', 마감);
  const 판 = 명령판(t, '공모한주소', { '신청현황.json': { items: [] }, '통합목록.json': { items: [판타지('2027-01-31'), 실사] } });
  const 보냄 = (...날들) => 날들.map((날) => 판.돌림(`${날}T09:05:00+09:00`, '--알림회차').r.급한공고.보냄);
  assert.deepStrictEqual(보냄('2026-12-26', '2026-12-29', '2026-12-31'), [1, 1, 1]);
  assert.deepStrictEqual(보냄('2027-01-25', '2027-01-29', '2027-01-31'), [1, 1, 1], '앞선 공모의 「1일」을 물려받지 않는다');
  판.쓰기('통합목록.json', { items: [판타지('2027-02-10')] });
  assert.deepStrictEqual(보냄('2027-02-04', '2027-02-10'), [1, 1], '주최가 마감을 늘리면 새 마감에 맞춰 알린다');
  판.쓰기('통합목록.json', { items: [판타지('2027-02-11')] });
  assert.deepStrictEqual(보냄('2027-02-11'), [0], '같은 공모의 마감을 하루 다르게 적은 글로 또 알리지 않는다');
});

test('모음 글로 알린 공고에 나중에 묶인 공식 글만 남아도 같은 단계는 또 알리지 않고, 마감이 다른 공모와 다음 단계는 알린다', (t) => {
  const 글 = (id, end) => ({ id, title: '광명역 미래비전 AI 영상 공모전', ai_video: { value: 'AI 영상' }, latest_review: { url: 'https://example.org/notice/8' }, calendar_20261110: { end } });
  const 사흘 = (모음, 공식) => {
    const 판 = 명령판(t, '늦게묶임', { '신청현황.json': { items: [] }, '통합목록.json': { items: [] } });
    return [[모음], [모음, 공식], [공식]].map((items, i) => {
      판.쓰기('통합목록.json', { items });
      return 판.돌림(`2026-12-${25 + i}T09:05:00+09:00`, '--알림회차').r.급한공고.보냄;
    });
  };
  assert.deepStrictEqual(사흘(글('모음', '2026-12-30'), 글('공식', '2026-12-31')), [1, 0, 0]);
  assert.deepStrictEqual(사흘(글('모음', '2026-12-30'), 글('다른공모', '2027-01-02')), [1, 0, 1]);
  assert.deepStrictEqual(사흘(글('모음', '2026-12-29'), 글('공식', '2026-12-29')), [1, 0, 1], '더 급한 단계는 다시 알린다');
});

/** 자동화 서버의 알린 기록. ledger는 서버가 받아 쓰는 신청 장부의 지문이다. */
const 서버의기록 = (at, 더 = {}) => ({ schema: 'synk-contest-alerted/v1', at: `${at}:00+09:00`, ledger: 'a1', sessions: {}, ...더 });

test('서버가 알림을 맡은 동안 PC는 같은 공모를 알리지 않고, 맡은 세션 글과 새로 확인한 누락만 낸다', (t) => {
  const 판 = 명령판(t, '공모서버맡음', {
    '신청현황.json': { items: [{ id: 'g', name: '광명역 공모', stage: '준비 중', deadline: '2026-12-27T18:00', owner_session: B }] },
    '통합목록.json': { items: [영상공고('가', '2026-12-28')] },
    '멈춤감시_서버.json': 서버의기록('2026-12-26T19:05'),
  });
  const 볼 = 판.돌림('2026-12-26T19:17:00+09:00').r;
  assert.deepStrictEqual([볼.알림맡음, 볼.급한공고, 볼.접수여유, 볼.세션글대기.length], ['서버', [], [], 1]);
  assert.deepStrictEqual(판.돌림('2026-12-26T19:17:00+09:00', '--급한공고알림').r, { 보냄: 0, 맡음: '서버' });
  const 첫 = 판.돌림('2026-12-26T19:17:00+09:00', '--접수여유알림').r;
  assert.deepStrictEqual([첫.보냄, 첫.세션글.map((x) => x.session_id)], [0, [B]], '세션 글은 서버 기록을 기다리지 않는다');
  assert.deepStrictEqual(판.돌림('2026-12-26T19:18:00+09:00', '--접수여유알림').r.세션글, []);
  assert.strictEqual(판.통들().length, 0);
  // 접수점검은 PC에만 있으므로 새로 확인한 누락은 PC가 보낸다
  const 이름 = require('node:crypto').createHash('sha256').update('g').digest('hex') + '.json';
  판.쓰기(path.join('접수점검', 이름), { id: 'g', deadline: '2026-12-27T18:00', checkedAt: '2026-12-26T19:10:00+09:00', items: [{ field: '동의서', status: '누락' }] });
  assert.strictEqual(판.돌림('2026-12-26T19:20:00+09:00').r.접수여유.length, 1);
  assert.strictEqual(판.돌림('2026-12-26T19:20:00+09:00', '--접수여유알림').r.보냄, 1);
  assert.match(판.통들()[0], /동의서 누락/);
  assert.strictEqual(판.돌림('2026-12-26T19:21:00+09:00', '--접수여유알림').r.보냄, 0);
  // 서버가 알린 단계는 판단할 때만 쓴다. PC 상태 파일에 적으면 그대로인 장부를 서버가 알릴 때마다 다시 올린다
  판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-27T12:05', { sessions: { '접수:g': { 알린단계: '6시간', 알린단계마감: '2026-12-27T09:00:00.000Z', 알린때: '2026-12-27T03:05:00.000Z' } } }));
  판.쓰기('관찰.json', [{ session_id: B, 상태: 'running', 끝글: '신청서 작성' }]);
  판.돌림('2026-12-27T12:17:00+09:00', '--관찰', path.join(판.폴더, '관찰.json'));
  assert.strictEqual(판.상태()['접수:g'].알린단계, '24시간');
});

test('급한 공고는 서버만 알리고, 접수 마감은 서버가 멈췄거나 장부를 못 받았거나 모르는 공모일 때 PC가 대신 알린다', (t) => {
  const 접수 = (id, deadline) => ({ id, name: `${id} 공모`, stage: '준비 중', deadline });
  const 판 = 명령판(t, '공모서버멈춤', {
    '신청현황.json': { items: [접수('알린', '2026-12-27T18:00'), 접수('안알린', '2026-12-27T17:00')] },
    '통합목록.json': { items: [영상공고('가', '2026-12-28')] },
    '멈춤감시_서버.json': 서버의기록('2026-12-26T18:05', { sessions: { '접수:알린': { 알린단계: '24시간', 알린때: '2026-12-26T09:05:00.000Z' } } }),
  });
  const 장부 = (때, ...items) => { 판.쓰기('신청현황.json', { items }); fs.utimesSync(path.join(판.폴더, '신청현황.json'), new Date(때), new Date(때)); };
  // 서버의 기록이 세 시간 넘게 묵었다
  const 볼 = 판.돌림('2026-12-26T21:17:00+09:00').r;
  assert.deepStrictEqual([볼.알림맡음, 볼.급한공고, 볼.접수여유.length], ['이 PC', [], 1]);
  assert.deepStrictEqual(판.돌림('2026-12-26T21:17:00+09:00', '--급한공고알림').r, { 보냄: 0, 맡음: '서버' }, '급한 공고를 이어받으면 같은 통이 다시 겹친다');
  assert.deepStrictEqual(판.돌림('2026-12-26T21:17:00+09:00', '--접수여유알림').r.공모, ['안알린 공모 (24시간 안쪽)'], '서버가 이미 알린 단계는 건너뛴다');
  // 서버는 잘 도는데 새로 맡은 공모를 모른다. 장부를 고치고 두 시간이 지난 기록에도 없으면 PC가 알린다
  장부('2026-12-28T13:00:00+09:00', 접수('새로', '2026-12-28T18:00'));
  판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-28T14:35'));
  assert.deepStrictEqual(판.돌림('2026-12-28T14:40:00+09:00').r.접수여유, []);
  판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-28T15:05'));
  assert.strictEqual(판.돌림('2026-12-28T15:17:00+09:00').r.접수여유.length, 1);
  판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-28T15:05', { sessions: { '접수:새로': { 알린단계: '6시간' } } }));
  assert.deepStrictEqual(판.돌림('2026-12-28T16:17:00+09:00').r.접수여유, [], '서버가 아는 공모의 다음 단계는 서버를 기다린다');
  // 서버가 장부를 받지 못했다고 알려 오면 기다리지 않는다
  장부('2026-12-29T13:00:00+09:00', 접수('막힘', '2026-12-29T18:00'));
  판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-29T13:05', { ledger: null }));
  assert.strictEqual(판.돌림('2026-12-29T13:17:00+09:00', '--접수여유알림').r.보냄, 1);
  assert.strictEqual(판.통들().length, 2);
  // 기록이 깨지거나 시각이 터무니없으면 서버가 맡은 것으로 보지 않는다
  for (const 기록 of ['{', 서버의기록('2027-12-29T13:05'), { ledger: 'a1', sessions: {} }]) {
    판.쓰기('멈춤감시_서버.json', 기록);
    const r = 감시.서버기록(판.폴더, new Date('2026-12-29T14:00:00+09:00'));
    assert.deepStrictEqual([r.있음, r.맡음], [true, false]);
  }
});

test('맡은 공모의 마감이 늘면 새 마감의 24시간 · 6시간 · 2시간 전에 다시 알리고, 서버가 앞 마감에 알린 것을 새 마감을 알린 것으로 치지 않는다', (t) => {
  const 장부 = (deadline) => ({ items: [{ id: 'g', name: '가 공모', stage: '준비 중', deadline, owner_session: B }] });
  const 판 = 명령판(t, '공모연장', { '신청현황.json': 장부('2026-12-26T18:00') });
  const 보냄 = (때) => { const r = 판.돌림(`2026-12-${때}:00+09:00`, '--접수여유알림').r; return [r.보냄, r.세션글.length]; };
  assert.deepStrictEqual(['25T18:05', '26T12:05', '26T16:05', '26T16:35'].map(보냄), [[1, 1], [1, 1], [1, 1], [0, 0]]);
  판.쓰기('신청현황.json', 장부('2026-12-30T18:00'));
  assert.deepStrictEqual(['29T18:05', '30T12:05', '30T16:05', '30T16:35'].map(보냄), [[1, 1], [1, 1], [1, 1], [0, 0]]);
  // 서버가 맡은 동안: 앞 마감에만 알린 서버 기록이면 PC가 받치고, 새 마감에 알린 기록이면 기다린다
  const 서버판 = 명령판(t, '공모연장서버', { '신청현황.json': 장부('2026-12-30T18:00') });
  fs.utimesSync(path.join(서버판.폴더, '신청현황.json'), new Date('2026-12-27T00:00:00Z'), new Date('2026-12-27T00:00:00Z'));
  const 볼것수 = (알린단계마감, 알린때) => {
    서버판.쓰기('멈춤감시_서버.json', 서버의기록('2026-12-30T12:35', { sessions: { '접수:g': { 알린단계: '2시간', 알린단계마감, 알린때 } } }));
    return 서버판.돌림('2026-12-30T12:40:00+09:00').r.접수여유.length;
  };
  assert.deepStrictEqual([볼것수('2026-12-26T09:00:00.000Z', '2026-12-26T07:05:00.000Z'), 볼것수('2026-12-30T09:00:00.000Z', '2026-12-30T03:35:00.000Z')], [1, 0]);
});

test('접수 여유: 마감 24시간 · 6시간 · 2시간 안쪽에 접수 준비 기록이 없으면 단계마다 한 번씩 낸다', () => {
  const 볼 = 감시.볼것({ items: [
    { id: 'c', name: '세라믹 공모', stage: '준비 중', deadline: '2026-11-23T17:00', owner_session: A },
    { id: 'g', name: '광명역 공모', stage: '준비 중', deadline: '2026-11-24T18:00', owner_session: B },
    { id: 'i', name: '아이돌 공모', stage: '준비 중', deadline: '2026-11-25T23:59', owner_session: A },
  ] }, new Date('2026-11-23T11:30:00+09:00'));
  const 상태 = { sessions: {} };
  const 첫 = 감시.접수여유(볼, 상태, new Date('2026-11-23T11:30:00+09:00'));
  assert.deepStrictEqual(첫.map(x => [x.이름, x.단계]), [['세라믹 공모', '6시간']], '광명역은 30.5시간, 아이돌은 60시간 남아 아직이다');
  상태.sessions['접수:c'] = { 알린단계: '6시간' };
  assert.strictEqual(감시.접수여유(볼, 상태, new Date('2026-11-23T12:30:00+09:00')).length, 0, '같은 단계는 다시 내지 않는다');
  assert.deepStrictEqual(감시.접수여유(볼, 상태, new Date('2026-11-23T15:30:00+09:00')).map(x => x.단계), ['2시간']);
  상태.sessions['접수:c'].준비끝 = '2026-11-23T15:40:00+09:00';
  assert.strictEqual(감시.접수여유(볼, 상태, new Date('2026-11-23T16:00:00+09:00')).length, 0, '접수 준비가 끝났으면 내지 않는다');
  assert.strictEqual(감시.접수여유(볼, { sessions: {} }, new Date('2026-11-23T17:10:00+09:00')).filter(x => x.id === 'c').length, 0, '마감이 지났으면 내지 않는다');
});

test('접수 여유 글: 마감 시각과 남은 시간을 쓰고, 세션 글은 유호님 칸을 마감 시각과 함께 여쭙게 한다', () => {
  const [x] = 감시.접수여유(감시.볼것({ items: [{ id: 'c', name: '세라믹 공모', stage: '준비 중', deadline: '2026-11-23T17:00' }] }, new Date('2026-11-23T11:30:00+09:00')),
    { sessions: {} }, new Date('2026-11-23T11:30:00+09:00'));
  const 글 = 감시.접수글([x]);
  assert.match(글, /11-23\(월\) 17:00 마감 · 5시간 남음/);
  assert.match(글, /세라믹 공모 \(맡은 세션 없음\)/);
  const 세션글 = 감시.접수세션글(x);
  assert.match(세션글, /마감은 11-23\(월\) 17:00이고 5시간 남음입니다/);
  assert.match(세션글, /남은 시간, 답을 받은 뒤 접수까지 드는 시간/);
  assert.match(세션글, /--접수준비끝 c /);
});

test('명령줄 --접수여유알림 · --접수준비끝: 한 통 보내고 맡은 세션 글을 내며, 준비가 끝나면 더 내지 않는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '공모접수-'));
  const 보낸곳 = path.join(폴더, '텔레그램');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, '신청현황.json'), JSON.stringify({ items: [{ id: 'g', name: '광명역 공모', stage: '준비 중', deadline: '2026-11-24T18:00', owner_session: B }] }));
  const 돌림 = (...인자) => {
    const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
    process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
    const 찍음 = []; const 원래 = console.log; console.log = (s) => 찍음.push(String(s));
    try { return { code: 감시.main([...인자, '--보관함', 폴더]), out: 찍음.join('\n') }; }
    finally { console.log = 원래; if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; }
  };
  const 점검폴더 = path.join(폴더, '접수점검');
  fs.mkdirSync(점검폴더);
  const 이름 = require('node:crypto').createHash('sha256').update('g').digest('hex') + '.json';
  fs.writeFileSync(path.join(점검폴더, 이름), JSON.stringify({ id: 'g', deadline: '2026-11-24T18:00',
    checkedAt: '2026-11-23T18:55:00+09:00', items: [{field: '동의서', status: '누락', detail: '비공개 메모'}] }));
  const 첫 = 돌림('--접수여유알림', '--지금', '2026-11-23T19:30:00+09:00');
  assert.strictEqual(첫.code, 0, 첫.out);
  const 결과 = JSON.parse(첫.out);
  assert.strictEqual(결과.보냄, 1);
  assert.deepStrictEqual(결과.세션글.map(x => x.session_id), [B]);
  const 통지 = fs.readFileSync(path.join(보낸곳, fs.readdirSync(보낸곳)[0]), 'utf8');
  assert.match(통지, /광명역 공모/);
  assert.match(통지, /동의서 누락/);
  assert.doesNotMatch(통지, /비공개 메모/);
  assert.match(돌림('--접수여유알림', '--지금', '2026-11-23T20:30:00+09:00').out, /"보냄":0/, '같은 단계는 다시 보내지 않는다');
  const 고친판 = (status) => fs.writeFileSync(path.join(점검폴더, 이름), JSON.stringify({ id:'g',deadline:'2026-11-24T18:00',
    checkedAt:'2026-11-23T20:30:00+09:00',items:[{field:'동의서',status},{field:'비공개 칸',status:'수정 중'}]}));
  for (const status of ['확인 중', '누락']) {
    고친판(status);
    assert.match(돌림('--접수여유알림','--지금','2026-11-23T20:33:00+09:00').out,/"보냄":0/);
  }
  고친판('확인됨');
  assert.match(돌림('--접수여유알림','--지금','2026-11-23T20:35:00+09:00').out,/"보냄":0/);
  고친판('누락');
  assert.match(돌림('--접수여유알림','--지금','2026-11-23T20:55:00+09:00').out,/"보냄":1/);
  assert.strictEqual(돌림('--접수준비끝', 'g', '--지금', '2026-11-24T09:00:00+09:00').code, 0);
  assert.match(돌림('--접수여유알림', '--지금', '2026-11-24T13:00:00+09:00').out, /"보냄":0/, '준비가 끝났으면 6시간 단계에도 보내지 않는다');
  assert.throws(() => 감시.main(['--접수준비끝', '없는id', '--보관함', 폴더]), /없습니다/);
  assert.strictEqual(fs.readdirSync(보낸곳).length, 2);
});

test('신청서와 서약서의 서명은 요강 원본이 일치해야 알리며 마감이 늘면 새 마감의 단계로 다시 센다', t => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '공모서류-'));
  const 보낸곳 = path.join(폴더, '통지'), 점검폴더 = path.join(폴더, '접수점검');
  t.after(() => fs.rmSync(폴더, {recursive:true, force:true}));
  fs.mkdirSync(점검폴더);
  const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
  process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; });
  const 요강 = path.join(폴더, '요강.txt');
  fs.writeFileSync(요강, '신청서와 서약서에 서명');
  const 판 = fs.statSync(요강, {bigint:true});
  const 기록 = {id:'g', deadline:'2026-11-24T18:00', checkedAt:'2026-11-24T16:00:00+09:00',
    items:[{field:'서명',document:'신청서',status:'본인 확인'}]};
  const 이름 = require('node:crypto').createHash('sha256').update('g').digest('hex') + '.json';
  fs.writeFileSync(path.join(폴더, '멈춤감시.json'), '{}');
  const 회차 = (시각) => {
    fs.writeFileSync(path.join(폴더, '신청현황.json'), JSON.stringify({items:[{id:'g',name:'공모',stage:'준비 중',deadline:기록.deadline}]}));
    fs.writeFileSync(path.join(점검폴더, 이름), JSON.stringify(기록));
    const 원래 = console.log; let 결과;
    console.log = 글 => { 결과 = JSON.parse(글); };
    try { assert.equal(감시.main(['--접수여유알림','--보관함',폴더,'--지금',시각]),0); }
    finally { console.log = 원래; }
    return 결과.보냄;
  };
  const 지금 = '2026-11-24T16:30:00+09:00';
  assert.equal(회차(지금), 1);
  assert.doesNotMatch(fs.readFileSync(path.join(보낸곳, fs.readdirSync(보낸곳)[0]), 'utf8'), /서명 본인 확인/);
  기록.evidence = {rules:요강};
  기록.rulesVersion = {size:String(판.size), mtimeNs:'1'};
  assert.equal(회차(지금), 0, '이력을 남기기 전에도 틀린 요강 판은 본인 확인을 보내지 않는다');
  기록.rulesVersion = {size:String(판.size), mtimeNs:String(판.mtimeNs)};
  const 상태파일 = path.join(폴더,'멈춤감시.json');
  const 옛상태 = JSON.parse(fs.readFileSync(상태파일,'utf8'));
  옛상태.sessions['접수:g'].알린점검 = ['서명 본인 확인'];
  fs.writeFileSync(상태파일,JSON.stringify(옛상태));
  assert.equal(회차(지금), 0, '이미 알린 단일 신청서 서명은 새 서류 이름으로 이관한다');
  assert.deepEqual(JSON.parse(fs.readFileSync(상태파일,'utf8')).sessions['접수:g'].알린점검,['신청서 서명 본인 확인']);
  기록.items[0].status = '확인됨';
  assert.equal(회차(지금), 0);
  기록.items[0].status = '본인 확인';
  assert.equal(회차(지금), 1);
  기록.deadline = '2026-11-25T12:00';
  기록.items.push({field:'서명',document:'서약서',status:'본인 확인'});
  assert.equal(회차(지금), 1);
  const 상태 = JSON.parse(fs.readFileSync(path.join(폴더,'멈춤감시.json'),'utf8')).sessions['접수:g'];
  assert.deepEqual([상태.알린단계,상태.알린단계마감],['24시간','2026-11-25T03:00:00.000Z']);
  assert.deepEqual(상태.알린점검,['신청서 서명 본인 확인','서약서 서명 본인 확인']);
  기록.rulesVersion.mtimeNs = '1';
  assert.equal(회차(지금), 0);
  기록.rulesVersion.mtimeNs = String(판.mtimeNs);
  기록.checkedAt = '2026-11-25T07:00:00+09:00';
  assert.equal(회차(기록.checkedAt), 1, '늘어난 마감의 6시간 안쪽에 들었다');
  assert.equal(회차(기록.checkedAt), 0);
  const A = {field:'서명',document:'서약서',itemId:'A/p1/sign',status:'누락'};
  const B = {field:'서명',document:'서약서',itemId:'B/p2/sign',status:'확인됨'};
  기록.items = [A,B];
  assert.equal(회차(기록.checkedAt), 1);
  기록.items = [B,A];
  assert.equal(회차(기록.checkedAt), 0);
  A.status = '확인 중';
  assert.equal(회차(기록.checkedAt), 0);
  A.status = '누락';
  assert.equal(회차(기록.checkedAt), 0);
  A.status = '확인됨';
  B.status = '누락';
  assert.equal(회차(기록.checkedAt), 1, '같은 종류의 다른 서약서가 새로 빠졌다');
});

test('명령줄 --알림회차(AI 없는 Windows 예약): 텔레그램 두 가지를 보내고 세션 글은 남겨, 다음 매시 감시가 텔레그램 없이 세션 글만 낸다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '공모알림회차-'));
  const 보낸곳 = path.join(폴더, '텔레그램');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, '신청현황.json'), JSON.stringify({ items: [{ id: 'g', name: '광명역 공모', stage: '준비 중', deadline: '2026-11-24T18:00', owner_session: B }] }));
  fs.writeFileSync(path.join(폴더, '통합목록.json'), JSON.stringify({ items: [
    { id: 'n', title: '국세청 장려금 숏폼 AI 공모전', calendar_20261110: { end: '2026-11-25' }, ai_video: { value: 'AI 영상' }, latest_review: { url: 'https://example.org/n' } },
  ] }));
  fs.writeFileSync(path.join(폴더, '공모지도.json'), JSON.stringify({ artifact_url: 'https://claude.ai/artifact/map' }));
  const 돌림 = (...인자) => {
    const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
    process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
    const 찍음 = []; const 원래 = console.log; console.log = (s) => 찍음.push(String(s));
    try { return { code: 감시.main([...인자, '--보관함', 폴더]), out: 찍음.join('\n') }; }
    finally { console.log = 원래; if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; }
  };
  const 회차 = 돌림('--알림회차', '--지금', '2026-11-23T19:30:00+09:00');
  assert.strictEqual(회차.code, 0, 회차.out);
  const r = JSON.parse(회차.out);
  assert.strictEqual(r.급한공고.보냄, 1);
  assert.strictEqual(r.접수여유.보냄, 1);
  assert.deepStrictEqual(r.접수여유.세션글대기, ['광명역 공모']);
  assert.strictEqual(r.접수여유.세션글, undefined, 'AI 없는 회차는 세션 글을 내지 않는다');
  assert.strictEqual(fs.readdirSync(보낸곳).length, 2);
  const 상태 = JSON.parse(fs.readFileSync(path.join(폴더, '멈춤감시.json'), 'utf8'));
  assert.strictEqual(상태.sessions['접수:g'].알린단계, '24시간');
  assert.strictEqual(상태.sessions['접수:g'].세션글단계, undefined);
  assert.match(돌림('--지금', '2026-11-23T20:10:00+09:00').out, /광명역 공모 \(24시간 알림을 세션에 아직 못 넘김\)/, '기본 출력이 매시 감시에 남은 세션 글을 알린다');
  assert.match(돌림('--알림회차', '--지금', '2026-11-23T20:05:00+09:00').out, /"보냄":0/, '같은 단계는 다시 보내지 않는다');
  const 매시 = JSON.parse(돌림('--접수여유알림', '--지금', '2026-11-23T20:17:00+09:00').out);
  assert.strictEqual(매시.보냄, 0, '텔레그램은 이미 나갔다');
  assert.deepStrictEqual(매시.세션글.map(x => x.session_id), [B]);
  assert.match(매시.세션글[0].글, /광명역 공모/);
  assert.deepStrictEqual(JSON.parse(돌림('--접수여유알림', '--지금', '2026-11-23T21:17:00+09:00').out).세션글, [], '넘긴 세션 글은 다시 내지 않는다');
  assert.strictEqual(fs.readdirSync(보낸곳).length, 2);
});

test('접수 여유 세션 글 대기: 준비가 끝났거나 맡은 세션이 없거나 마감이 지났으면 빼고, 더 급한 단계가 오면 다시 낸다', () => {
  const 지금 = new Date('2026-11-23T12:00:00+09:00');
  const 볼 = 감시.볼것({ items: [
    { id: 'c', name: '세라믹 공모', stage: '준비 중', deadline: '2026-11-23T17:00', owner_session: A },
    { id: 'o', name: '주인 없는 공모', stage: '준비 중', deadline: '2026-11-23T17:00' },
    { id: 'd', name: '끝난 공모', stage: '준비 중', deadline: '2026-11-23T17:00', owner_session: B },
  ] }, 지금);
  const 상태 = { sessions: { '접수:c': { 알린단계: '6시간' }, '접수:o': { 알린단계: '6시간' }, '접수:d': { 알린단계: '6시간', 준비끝: '2026-11-23T11:00:00+09:00' } } };
  assert.deepStrictEqual(감시.세션글대기(볼, 상태, 지금).map(x => x.id), ['c']);
  상태.sessions['접수:c'].세션글단계 = '6시간';
  assert.strictEqual(감시.세션글대기(볼, 상태, 지금).length, 0);
  상태.sessions['접수:c'].알린단계 = '2시간';
  assert.deepStrictEqual(감시.세션글대기(볼, 상태, 지금).map(x => x.단계), ['2시간']);
  assert.strictEqual(감시.세션글대기(볼, 상태, new Date('2026-11-23T17:30:00+09:00')).length, 0);
});

test('이미 알린 단계에서 새로 확인한 본인 서명과 누락만 다시 알린다', () => {
  const 지금 = new Date('2026-11-23T12:00:00+09:00');
  const 볼 = [{ id: 'x', 마감: '2026-11-23T17:00' }];
  const 상태 = {sessions: {'접수:x': {알린단계: '6시간'}}};
  assert.equal(감시.접수여유(볼, 상태, 지금, () => null).length, 0);
  assert.equal(감시.접수여유(볼, 상태, 지금, () => ['서명 본인 확인']).length, 1);
  상태.sessions['접수:x'].알린점검 = ['서명 본인 확인'];
  assert.equal(감시.접수여유(볼, 상태, 지금, () => ['서명 본인 확인']).length, 0);
  assert.equal(감시.접수여유(볼, 상태, 지금, () => ['서명 본인 확인', '신청서 누락']).length, 1);
});

test('예약등록: 운영 사본의 숨김 실행기로 --알림회차를 :05 · :35에 30분마다 건다', () => {
  const m = 감시.예약명령(new Date(2026, 10, 29, 12, 50));
  assert.strictEqual(m.시작글, '2026-11-29 13:05');
  assert.strictEqual(감시.예약명령(new Date(2026, 10, 29, 13, 5)).시작글, '2026-11-29 13:35', '지금 정각이면 다음 자리로');
  if (m.모드 === 'rust') {
    assert.match(m.실행, /synk-hidden-run(\.exe)?$/i);
    assert.match(m.인자, /^--한도 600 ".*공모멈춤감시\.js" --알림회차$/);
  } else {
    assert.match(m.인자, /숨김실행\.py" --한도 600 ".*공모멈춤감시\.js" --알림회차$/);
  }
  assert.match(m.ps, /-RepetitionInterval \(New-TimeSpan -Minutes 30\)/);
  assert.match(m.ps, /-TaskName 'SYNK 공모 알림'/);
  const legacy = 감시.예약명령(new Date(2026, 10, 29, 12, 50), { env: { ...process.env, SYNK_HIDDEN_RUN_LEGACY: '1' } });
  assert.equal(legacy.모드, 'python');
  assert.match(legacy.인자, /숨김실행\.py" --한도 600 ".*공모멈춤감시\.js" --알림회차$/);
});

test('급한 공고: SHIFT · AI 7일 내 공고도 포함하고, 조건부 경고와 알림 문구를 구분한다(12-08)', () => {
  const 혼합열린 = [
    { id: 'v1', 이름: '영상 공모', 전체이름: '2026 AI 영상 공모전', 값: 'AI 영상', 마감: '2026-11-24', 마감글: '2026-11-24 18:00 KST', 자격: '됨' },
    { id: 's1', 이름: 'AX 경진대회', 전체이름: 'AI 행정혁신 경진대회', 값: 'SHIFT · AI', 마감: '2026-11-25', 마감글: '2026-11-25 18:00 KST', 자격: '됨', 주소: 'https://example.org/ax', 공고조건: { 상금합계만원: 500 } },
    { id: 's2', 이름: 'AI 수기', 전체이름: '생성형 AI 활용 수기 공모전', 값: 'SHIFT · AI', AI허용: '조건부 허용', 마감: '2026-11-26', 마감글: '2026-11-26 18:00 KST', 자격: '됨' },
    { id: 'e1', 이름: '슬로건', 전체이름: '단종문화제 슬로건 공모전', 값: '기타 공모', 마감: '2026-11-24', 마감글: '2026-11-24 18:00 KST', 자격: '됨' },
    { id: 'u1', 이름: '미확인 영상', 전체이름: '일반 영상 공모전', 값: '영상', 마감: '2026-11-24', 마감글: '2026-11-24 18:00 KST', 자격: '됨' },
  ];
  const r = 감시.급한공고(혼합열린, { sessions: {} }, 새벽);
  assert.deepStrictEqual(r.map(x => [x.id, x.갈래, x.단계, x.AI조건부]), [
    ['v1', 'AI 영상', '3일', false],
    ['s1', 'SHIFT · AI', '3일', false],
    ['s2', 'SHIFT · AI', '7일', true],
  ]);
  const 혼합글 = 감시.급한글(r, 'https://claude.ai/artifact/map');
  assert.match(혼합글, /공모\(AI 영상 · SHIFT\)가 3건 있습니다/);
  assert.match(혼합글, /AI 행정혁신 경진대회 \(SHIFT, 총상금 500만 원\)/);
  assert.match(혼합글, /생성형 AI 활용 수기 공모전 \(SHIFT, AI는 조건부 허용이라 조건 확인 필요\)/);
  const 시프트만 = 감시.급한글([r[1]]);
  assert.match(시프트만, /SHIFT 커리어 공모가 1건 있습니다/);
  const 영상만 = 감시.급한글([r[0]]);
  assert.match(영상만, /AI 영상 공모가 1건 있습니다/);
});

test('급한 공고(12-08): 유료 결제 필수 공고는 자동 알림에서 빼고, 수상 편수 · 참가 전원 보상을 덧말에 싣는다', () => {
  const 목록 = [
    { id: 'p1', 이름: '유료 플랫폼 AI 영상 공모', 값: 'AI 영상', 마감: '2026-11-24', 마감글: '2026-11-24', 자격: '됨', 공고조건: { 유료툴필수: true } },
    { id: 'r1', 이름: '수상 많은 SHIFT 해커톤', 값: 'SHIFT · AI', 마감: '2026-11-25', 마감글: '2026-11-25', 자격: '됨', 공고조건: { 수상편수: 22, 참가보상: true } },
    { id: 'r2', 이름: '보통 AI 영상 공모', 값: 'AI 영상', 마감: '2026-11-26', 마감글: '2026-11-26', 자격: '됨' },
  ];
  const r = 감시.급한공고(목록, { sessions: {} }, 새벽);
  assert.deepStrictEqual(r.map(x => x.id), ['r1', 'r2']);
  assert.deepStrictEqual([r[0].수상편수, r[0].참가보상, r[1].수상편수, r[1].참가보상], [22, true, null, false]);
  const 글 = 감시.급한글(r);
  assert.match(글, /수상 많은 SHIFT 해커톤 \(SHIFT, 수상 22편, 참가 전원 보상\)/);
  assert.match(글, /  보통 AI 영상 공모$/);
  assert.doesNotMatch(글, /유료 플랫폼/);
  assert.doesNotMatch(글, /공모 지도:/, '지도주소가 비면 지도 줄을 넣지 않는다');
  assert.strictEqual(감시.기본지도주소, 'https://workspace.synk.im');
});

test('명령줄 --알림회차(12-08): 공모지도.json의 artifact_url이 없으면 급한 공고 글에 워크스페이스 주소를 공모 지도로 싣는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '공모알림기본주소-'));
  const 보낸곳 = path.join(폴더, '텔레그램');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, '신청현황.json'), JSON.stringify({ items: [] }));
  fs.writeFileSync(path.join(폴더, '통합목록.json'), JSON.stringify({ items: [
    { id: 'n', title: '국세청 장려금 숏폼 AI 공모전', calendar_20261110: { end: '2026-11-25' }, ai_video: { value: 'AI 영상' }, latest_review: { url: 'https://example.org/n' } },
  ] }));
  const 앞 = process.env.SYNK_TG_DRYRUN_DIR;
  process.env.SYNK_TG_DRYRUN_DIR = 보낸곳;
  const 찍음 = []; const 원래 = console.log; console.log = (s) => 찍음.push(String(s));
  let code;
  try { code = 감시.main(['--알림회차', '--보관함', 폴더, '--지금', '2026-11-23T19:30:00+09:00']); }
  finally { console.log = 원래; if (앞 === undefined) delete process.env.SYNK_TG_DRYRUN_DIR; else process.env.SYNK_TG_DRYRUN_DIR = 앞; }
  assert.strictEqual(code, 0, 찍음.join('\n'));
  const 글 = fs.readdirSync(보낸곳).map((n) => fs.readFileSync(path.join(보낸곳, n), 'utf8')).find((x) => /국세청/.test(x));
  assert.match(글, /공모 지도: https:\/\/workspace\.synk\.im/);
});
