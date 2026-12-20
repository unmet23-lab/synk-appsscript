// PULSE 컷표 연결(tools/PULSE컷표.js · 2026-12-19) — 의뢰서 → 컷표 → 앱 1차 판 → 손님 승인 → 굽기 전 대조.
// 지키는 것: 사람이 앱에서 고친 장면 · 그림 · 차례를 소리 없이 덮지 않는다, 끊긴 뒤 다시 돌려도 장면이 겹치지 않는다,
//   손님이 승인한 판과 다르면 굽기가 멈춘다, 검수 요청 · 승인 · 결제를 도구가 부르지 못한다, 손님 자료가 주문 폴더 밖으로 나가지 않는다.
// 회사 서버 코드를 임시 폴더에 실제로 띄워 쓴다(fixtures/PULSE합성회사.mjs). 운영 서버 · 자격은 읽지 않는다.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { 합성회사, 그림, 의뢰답, 회사 as 회사폴더 } from './fixtures/PULSE합성회사.mjs';

const 도구 = createRequire(import.meta.url)('../tools/PULSE컷표.js'), 의뢰도구 = createRequire(import.meta.url)('../tools/PULSE의뢰.js');
const 보관 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-orders-')));
process.env.SYNK_PULSE_ORDERS = 보관;
const 정리 = []; let 회사약속 = null;
// 한 서버를 시험들이 함께 쓰되, 하루 의뢰 접수 한도에 닿기 전에 새 서버로 바꾼다
// 주문 번호 끝 네 글자는 무작위(65,536가지)이고 서버는 제가 준 번호만 피한다. 새 서버가 앞 서버와 같은 번호를 주면 앞 시험이 쓰던 주문 폴더가 그대로 잡혀
// 「다른 주문의 기록이 섞여 있어」로 깨졌다(12-20 CI). 새 주문은 늘 빈 폴더에서 시작한다.
const 새회사 = async () => {
  const f = await 합성회사({ after: (할일) => 정리.push(할일) }), 주문 = f.주문;
  f.주문 = async (...a) => { const o = await 주문(...a); fs.rmSync(path.join(보관, o.번호), { recursive: true, force: true }); return o; };
  return f;
};
const 회사 = async () => { if (!회사약속 || (await 회사약속).주문수() >= 5) 회사약속 = 새회사(); return 회사약속; };
after(async () => { for (const 할일 of 정리) await 할일(); fs.rmSync(보관, { recursive: true, force: true }); });
const 안돌림 = { 검사: async () => [] }; // 컷표 검사(파이썬)는 「끝까지」 시험이 실제로 돈다
const 읽기 = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const 쓰기 = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.isBuffer(v) ? v : typeof v === 'string' ? v : JSON.stringify(v, null, 2)); };
const 해시 = (바이트) => createHash('sha256').update(바이트).digest('hex');
const 목록 = (폴더) => fs.readdirSync(폴더, { recursive: true }).map(String).sort();
const 속목록 = (폴더) => 목록(폴더).map((p) => { const q = path.join(폴더, p); return [p, fs.lstatSync(q).isFile() ? 해시(fs.readFileSync(q)) : '']; }); // 이름만이 아니라 속까지 그대로인지 본다

const 견본 = (주문) => ({
  틀: 2, 의뢰: { 번호: 주문.번호, 프로젝트: 주문.id }, 편: { 이름: '합성 탄산수 15초', 길이: 15 },
  소리: { 원고: [['C1', '첫 모금이에요.'], ['C2', 0.4, 1.8, '기포가 두 번 터져요.'], { 컷: 'C2', 글: '톡, 톡.' }] },
  글자: [{ 글: '두 번 톡.', 어디: 'C3 1.0초부터 끝까지' }],
  detail: [
    { cut: 'C1', line: '첫 모금', 손님글: '운동을 마친 사람이 병을 딴다.', dur: 3, 시작그림: '정지/C1.png' },
    { cut: 'C2', line: '두 번 톡', 손님제목: '기포가 두 번', 손님글: '기포가 두 번 올라온다.', dur: 2, 시작그림: '정지/C2.png', 판: 'C2' },
    { cut: 'C2', line: '두 번 톡 뒤', dur: 1.5, 시작그림: '받음/C2_끝.png', 판: 'C2뒤' },
    { cut: 'C3', line: '끝', 손님글: '병과 로고가 선다.', dur: 4, 시작그림: ['정지/C3.png'] },
  ],
});
/** 주문 폴더에 편을 지어 둔다(만들기를 거치지 않는 시험용). */
function 편짓기(주문, 고침 = () => {}) {
  const 편 = path.join(보관, 주문.번호, '편_20261219'), 컷표 = 견본(주문);
  for (const [i, 컷] of ['C1', 'C2', 'C3'].entries()) 쓰기(path.join(편, '정지', `${컷}.png`), 그림(100 + i));
  fs.mkdirSync(path.join(편, '받음'), { recursive: true });
  고침(컷표, 편);
  쓰기(path.join(편, '컷표.json'), 컷표);
  return 편;
}
const 고쳐쓰기 = (편, 고침) => { const p = path.join(편, '컷표.json'), v = 읽기(p); 고침(v); 쓰기(p, v); };
const 올리기 = (ws, 편, 더 = {}) => 도구.올리기(ws, 편, { ...안돌림, 실행: true, ...더 });
const 상태들 = (r) => Object.fromEntries([...r.계획.컷, ...r.계획.숨길].map((x) => [x.이름, x.상태]));
const 연결 = (편) => 읽기(path.join(편, '앱연결.json'));

// ───────── 옮김표(순수 함수) ─────────
const 표 = (고침 = () => {}) => { const v = 견본({ 번호: 'P-1219-AAAA', id: 'x' }); 고침(v); return 도구.옮김표(v, { 손님글확인: true }); };
test('옮김표: 토막을 한 장면으로 합치고 원고 세 꼴과 글자의 컷을 읽는다', () => {
  const r = 표();
  assert.deepEqual(r.탈, []);
  assert.deepEqual(r.컷들.map((c) => [c.이름, c.값]), [
    ['C1', { title: '첫 모금', description: '운동을 마친 사람이 병을 딴다.', narration: '첫 모금이에요.', screenText: '', duration: 3, visibility: 'customer' }],
    ['C2', { title: '기포가 두 번', description: '기포가 두 번 올라온다.', narration: '기포가 두 번 터져요.\n톡, 톡.', screenText: '', duration: 3.5, visibility: 'customer' }],
    ['C3', { title: '끝', description: '병과 로고가 선다.', narration: '', screenText: '두 번 톡.', duration: 4, visibility: 'customer' }],
  ]);
  assert.equal(표((v) => { v.글자[0].컷 = 'C1'; }).컷들[0].값.screenText, '두 번 톡.', '「컷」 칸이 「어디」보다 먼저다');
  assert.equal(표((v) => { v.detail[0].dur = 0.1; v.detail.splice(1, 0, { cut: 'C1', dur: 0.2 }); }).컷들[0].값.duration, 0.3, '초 합에 부동소수 꼬리가 남지 않는다');
  assert.equal(표((v) => { v.소리.원고[0][1] = '첫 모금이에요.\n 두 줄로 적은 말'; }).컷들[0].값.narration, '첫 모금이에요. 두 줄로 적은 말', '원고 한 줄은 장면에서도 한 줄이다');
});
test('옮김표: 어디에도 붙지 않는 글, 모르는 꼴, 빈 손님 글, 한도 넘침은 탈이다', () => {
  const 탈 = (고침) => 표(고침).탈.map((x) => `${x.컷}: ${x.글}`).join('\n');
  assert.match(탈((v) => { v.글자[0].어디 = '끝 화면'; }), /글자 「두 번 톡\.」이 어느 컷에 뜨는지/);
  assert.match(탈((v) => { v.글자[0].어디 = 'C30 끝'; }), /어느 컷에 뜨는지/, 'C30을 C3으로 읽지 않는다');
  assert.match(탈((v) => { v.글자[0].컷 = 'C9'; }), /어느 컷에 뜨는지/, '「컷」이 틀리면 「어디」로 때우지 않는다');
  assert.match(탈((v) => { v.소리.원고.push(['C9', '없는 컷']); }), /붙을 컷이 없습니다/);
  assert.match(탈((v) => { v.소리.원고.push(['C1', '초', '글']); }), /꼴을 읽을 수 없습니다/);
  assert.match(탈((v) => { v.소리.원고.push('C1 첫 모금'); }), /꼴을 읽을 수 없습니다/);
  assert.match(탈((v) => { v.detail[0].손님글 = ' '; }), /C1: 「손님글」이 비었습니다/);
  assert.match(탈((v) => { v.detail[2].손님글 = '둘째 토막 글'; }), /둘째 토막부터는/);
  assert.match(탈((v) => { v.detail[0].손님글 = '가'.repeat(3001); }), /설명이 3000자를 넘습니다/);
  assert.match(탈((v) => { v.detail[0].손님글 = '가\u0007'; }), /제어 글자/);
  assert.match(탈((v) => { v.detail[0].dur = '셋'; }), /「dur」의 합/);
  assert.match(탈((v) => { v.detail.push({ cut: 'C1', dur: 1 }); }), /사이에 다른 컷이 끼어/);
  assert.match(탈((v) => { v.detail[0].cut = '차례'; v.소리.원고[0][0] = '차례'; }), /차례: 「차례」는 --앱고침덮기에서/);
  assert.equal(도구.앞컷('C1 처음부터', ['C1', 'C10']), 'C1');
  assert.equal(도구.앞컷('C10, 1초', ['C1', 'C10']), 'C10');
});
test('옮김표: 손님은 장면마다 그림 한 장만 본다 — 첫 토막은 정지/ 그림, 둘째부터는 같은 그림이나 받음/ 그림만', () => {
  const 주문 = { 번호: 'P-1219-AAAA', id: '00000000-0000-4000-8000-000000000001' };
  const 편 = 편짓기(주문);
  const 탈 = (고침, 그림켬 = true) => { const v = 견본(주문); 고침(v); return 도구.옮김표(v, { 편, 그림: 그림켬 }).탈.map((x) => `${x.컷}: ${x.글}`).join('\n'); };
  assert.equal(탈(() => {}), '');
  assert.match(탈((v) => { v.detail[2].시작그림 = '정지/C1.png'; }), /C2: 한 컷에 정지\/ 그림이 둘/);
  assert.match(탈((v) => { v.detail[0].시작그림 = '받음/C0_끝.png'; }), /C1: 첫 토막은 정지\/ 안의 그림/);
  assert.match(탈((v) => { delete v.detail[0].시작그림; }), /C1: 첫 토막에 「시작그림」이 없습니다/);
  assert.equal(탈((v) => { delete v.detail[0].시작그림; }, false), '', '글 콘티 단계에는 시작 그림이 없어도 된다');
  assert.match(탈((v) => { v.detail[0].시작그림 = '정지/없음.png'; }), /파일이 없습니다/);
  assert.match(탈((v) => { v.detail[0].시작그림 = '~/없는 그림.png'; }, false), /정지\/나 받음\/ 밖/, '집 폴더 표시도 푼 자리로 본다');
  assert.match(탈((v) => { v.detail[0].시작그림 = '../../P-1111-AAAA/편_20261111/정지/C1.png'; }, false), /정지\/나 받음\/ 밖/);
  쓰기(path.join(편, '정지', '글.png'), '그림이 아님');
  assert.match(탈((v) => { v.detail[0].시작그림 = '정지/글.png'; }), /PNG나 JPEG/);
});
test('말 견주기: 문장 부호와 띄어쓰기만 빼고, 숫자와 기호는 남기며, 줄은 통째로만 고른다', () => {
  const 같나 = (a, b) => 도구.말다듬기(a) === 도구.말다듬기(b);
  assert.ok(같나('첫 모금이에요.', '「첫모금이에요」')); assert.ok(같나('정말요?!', '정말요')); assert.ok(같나('음…', '음...'));
  assert.ok(!같나('1.5% 할인', '15% 할인')); assert.ok(!같나('1.5% 할인', '1.5 할인')); assert.ok(!같나('3,900원', '3900원')); assert.ok(!같나('24 7', '247'));
  assert.ok(!같나('.5% 할인', '5% 할인')); assert.ok(!같나('단 .5%', '단 5%')); assert.ok(같나('끝. 다섯', '끝 다섯'));
  assert.ok(!같나('1. 5초 만에 흡수', '1.5초 만에 흡수')); assert.ok(!같나('하나, 1…5', '하나, 1.5')); assert.ok(!같나('1!5', '15'));
  assert.ok(!같나('１５% 할인', '１.５% 할인')); assert.ok(!같나('１ ５개', '１５개')); assert.ok(같나('１５％ 할인！', '15% 할인')); assert.ok(!같나('٣.٥', '٣٥'));
  // 주소나 제품 이름 안의 점은 문장의 끝이 아니다. 문장의 끝은 점 뒤를 띄운 것이다
  assert.ok(!같나('공식몰은 synk.im입니다', '공식몰은 synkim입니다')); assert.ok(!같나('Node.js로', 'Nodejs로')); assert.ok(!같나('주소는 www.synk.한국', '주소는 www.synk한국')); assert.ok(같나('좋아요. 다음은 빵', '좋아요 다음은 빵')); assert.ok(같나('주소는 synk.im.', '주소는 synk.im'));
  assert.deepEqual(도구.줄고르기([도구.말다듬기('3, 2, 1.'), 도구.말다듬기('100% 과즙.')].join(' '), [도구.말다듬기('3, 2, 1. 100% 과즙.')]), [0], '한 줄을 두 구간으로 나눠 말해도 같은 줄이다');
  const 줄들 = ['최대50%할인', '오늘만', '무료배송'];
  assert.deepEqual(도구.줄고르기('최대50%할인무료배송', 줄들), [0, 2]); assert.deepEqual(도구.줄고르기('', 줄들), []);
  // 줄과 줄 사이에서도 숫자가 붙어 다른 수가 되지 않는다
  const 수줄 = ['1+1', '50% 할인'].map(도구.말다듬기); assert.deepEqual(도구.줄고르기(도구.말다듬기('1+1 50% 할인'), 수줄), [0, 1]); assert.equal(도구.줄고르기(도구.말다듬기('1+150% 할인'), 수줄), null);
  assert.equal(도구.줄고르기('50%할인', 줄들), null); assert.equal(도구.줄고르기('무료배송오늘만', 줄들), null); assert.equal(도구.줄고르기('오늘만오늘만', 줄들), null);
});

// ───────── 만들기 ─────────
test('만들기: 확인과 방향이 끝난 주문에 편을 짓고, 다시 돌리면 「의뢰」 칸만 새로 쓴다', async () => {
  const f = await 회사(), ws = f.ws();
  const o = await f.주문({ 답: { voice: 'narration', music: 'quiet', finish: 'custom', endCard: 'line', endLine: '두 번 톡.' },
    파일: [{ 칸: 'front', 이름: '정면 사진.png', 속: 그림(21) }, { 칸: 'front', 이름: '정면 사진2.png', 속: 그림(22) }, { 칸: 'logo', 이름: 'logo.png', 속: 그림(23) }] });
  { const p = structuredClone(f.app.store.get('clientProjects', o.id)); p.studio.strategy.data.notes = '직원만 보는 메모 XQZ'; f.app.store.put('clientProjects', o.id, p); } assert.equal((await o.읽기()).studio.strategy.data.notes, '직원만 보는 메모 XQZ');
  const 방 = path.join(보관, o.번호);
  const 봄 = await 도구.만들기(ws, o.번호);
  assert.equal(봄.새편, true); assert.equal(봄.받을까, true); assert.equal(fs.existsSync(방), false, '미리 보기가 주문 폴더를 만들었다');
  const r = await 도구.만들기(ws, o.번호, { 실행: true });
  const 컷표 = 읽기(path.join(r.편, '컷표.json'));
  assert.equal(컷표.의뢰.번호, o.번호); assert.equal(컷표.의뢰.프로젝트, o.id); assert.equal(컷표.의뢰.방향.이름, '두 번');
  assert.equal(컷표.편.길이, 15); assert.equal(컷표.편.비율, '9:16'); assert.equal(컷표.한문장, '기포가 두 번 터져요.');
  assert.equal(컷표.소리.목소리, '내레이션'); assert.equal(컷표.소리.음악, '음악 없이'); assert.deepEqual(컷표.글자, [{ 글: '두 번 톡.', 어디: '끝 화면', 컷: '' }]);
  assert.deepEqual(목록(path.join(r.편, 'ref')), ['로고.png', '정면_1.png', '정면_2.png', '제품_정면.png', `인물_${컷표.의뢰.모델.이름}.webp`].sort());
  assert.equal(컷표.인물[컷표.의뢰.모델.이름].기준그림, `ref/인물_${컷표.의뢰.모델.이름}.webp`);
  const 온글 = fs.readFileSync(path.join(r.편, '컷표.json'), 'utf8');
  for (const 새는 of ['buyer@pulse-synthetic.test', '김합성', '합성 음료', 'XQZ']) assert.ok(!온글.includes(새는), `컷표에 ${새는}이 들어갔다`);
  // 기획이 칸을 채우고 손님 파일이 하나 늘어난 뒤 다시 돌린다
  고쳐쓰기(r.편, (v) => { v.컨셉 = '기획이 쓴 컨셉'; v.한문장 = '기획이 고친 문장'; v.detail = [{ cut: 'C1' }]; });
  쓰기(path.join(r.편, 'ref', '제품_정면.png'), 그림(99)); fs.mkdirSync(path.join(r.편, 'ref', '직접찍음'));
  await 도구.만들기(ws, o.번호, { 실행: true });
  const 뒤 = 읽기(path.join(r.편, '컷표.json'));
  assert.equal(뒤.컨셉, '기획이 쓴 컨셉'); assert.equal(뒤.한문장, '기획이 고친 문장'); assert.deepEqual(뒤.detail, [{ cut: 'C1' }]); assert.equal(뒤.의뢰.번호, o.번호);
  assert.deepEqual(fs.readFileSync(path.join(r.편, 'ref', '제품_정면.png')), 그림(99), '기획이 바꾼 기준 그림을 덮었다');
  assert.equal(목록(path.join(r.편, 'ref')).length, 5 + 1, '같은 파일을 다른 이름으로 또 옮겼다');
  // 손님 자료를 받는 사이 기획이 저장한 것을 옛 사본으로 덮지 않는다
  const 받는중 = async (고침) => { fs.rmSync(path.join(방, '손님자료'), { recursive: true }); return 도구.만들기(ws, o.번호, { 실행: true, 받기: async (...a) => { const v = await 의뢰도구.받기(...a); 고쳐쓰기(r.편, 고침); return v; } }); };
  await 받는중((v) => { v.컨셉 = '받는 사이에 고친 컨셉'; }); assert.equal(읽기(path.join(r.편, '컷표.json')).컨셉, '받는 사이에 고친 컨셉');
  await assert.rejects(받는중((v) => { v.의뢰.상품 = '손으로 고침'; }), /받는 사이 컷표\.json이/); assert.equal(읽기(path.join(r.편, '컷표.json')).의뢰.상품, '손으로 고침');
  // 편이 둘이면 고르지 않는다
  fs.mkdirSync(path.join(방, '편_20261231'));
  await assert.rejects(도구.만들기(ws, o.번호, { 실행: true }), /둘 이상/);
  fs.rmdirSync(path.join(방, '편_20261231'));
  fs.renameSync(r.편, path.join(방, '편_시험')); const 앞목록 = 목록(방); await assert.rejects(도구.만들기(ws, o.번호, { 실행: true }), /편_<YYYYMMDD> 꼴이 아니라/); assert.deepEqual(목록(방), 앞목록);
});
test('만들기: 방향 전 · 확인 전 · 사진 상품 · 다른 언어 · 새 답 칸이면 아무것도 쓰지 않고 멈춘다', async () => {
  const f = await 회사(), ws = f.ws();
  const 멈춤 = async (o, 글) => { await assert.rejects(도구.만들기(ws, o.번호, { 실행: true }), 글); assert.equal(fs.existsSync(path.join(보관, o.번호)), false, '멈췄는데 폴더를 만들었다'); };
  await 멈춤(await f.주문({ 방향: '확인전' }), /의뢰서 확인을 먼저/);
  const o = await f.주문({ 방향: '보냄' });
  await 멈춤(o, /방향을 먼저 정해/);
  const 사진 = await f.주문({ 방향: '없음', 답: { package: 'photo' } }); await 멈춤(사진, /영상 상품만/);
  const 저장 = (o, 고침) => { const p = structuredClone(f.app.store.get('clientProjects', o.id)); 고침(p); f.app.store.put('clientProjects', o.id, p); };
  const 다 = await f.주문();
  저장(다, (p) => { p.studio.request.answers.새물음 = '새 답'; }); await 멈춤(다, /모르는 답이 있습니다[\s\S]*새물음/);
  저장(다, (p) => { delete p.studio.request.answers.새물음; p.studio.request.answers.facts = '문의는 010-1234-5678로'; }); await 멈춤(다, /이메일이나 전화번호[\s\S]*의뢰\.답\.근거/);
  for (const 글 of ['0212345678', '031-123-4567', '07012345678', '+821012345678', '+82 2 1234 5678', '15881234', '01012345678', '(02)1234-5678', '0507-1234-5678', '+82 (0)2-1234-5678', '담당자 010 - 1234 - 5678', '02 - 123 - 4567', '1588 - 1234', '010–1234–5678', '010  1234  5678']) assert.equal(도구.연락처찾기({ 글 }).length, 1, 글);
  for (const 글 of ['3,900원', '2026-12-19', '1+1 행사', '500ml 24병', '1588', '20261219', 'https://example.com/post/2022-1234-5678', '제2022-1045-0031호', '2022 - 1234 - 5678', '1500 - 2000ml']) assert.equal(도구.연락처찾기({ 글 }).length, 0, 글);
  assert.deepEqual(도구.연락처찾기({ 의뢰: { 프로젝트: 'd68f3202-1234-4567-8901-0123456789ab', 지문: '01012345678', 답: { 근거: '02-1234-4567' } } }), ['의뢰.답.근거'], '앱이 붙인 번호를 전화번호로 읽지 않는다');
  저장(다, (p) => { p.studio.request.answers.facts = ''; p.studio.strategy.data.screenCopy = '주문 1588-1234'; }); await 멈춤(다, /--광고연락처/);
  const r = await 도구.만들기(ws, 다.번호, { 광고연락처: true }); assert.equal(r.컷표.의뢰.답.화면글자, '주문 1588-1234');
  // 제작 설계에서 고칠 수 없는 손님 말은 연락처만 가리고 짓는다
  저장(다, (p) => { p.studio.strategy.data.screenCopy = ''; Object.assign(p.studio.request.answers, { avoidNote: '1588-0000 같은 광고 느낌과 a@b.kr 노출 금지', avoidFeel: '010 - 1234 - 5678 전단지 느낌' }); p.studio.request.directionProposal.options.forEach((x) => { x.flow[0].text = '끝에 02-123-4567이 뜬다'; }); });
  const 가린 = (await 도구.만들기(ws, 다.번호)).컷표; assert.deepEqual(도구.연락처찾기(가린), []); assert.deepEqual([가린.의뢰.답.피할말.at(-1), 가린.의뢰.답.피할느낌, 가린.의뢰.방향.흐름[0].text], ['(연락처는 의뢰서.json에) 같은 광고 느낌과 (연락처는 의뢰서.json에) 노출 금지', '(연락처는 의뢰서.json에) 전단지 느낌', '끝에 (연락처는 의뢰서.json에)이 뜬다']);
  const 가짜 = { get: async (p) => { const d = await ws.get(p); if (d.project) d.project.translation = { locale: 'mn' }; return d; } };
  await assert.rejects(도구.만들기(가짜, 다.번호), /한국어 프로젝트만/);
  // 방향 기록이 없는 옛 의뢰는 이미 보낸 판이나 정한 모델로 이어 간다
  const 옛 = await f.주문({ 방향: '없음' });
  await 멈춤(옛, /방향을 먼저 정해/);
  저장(옛, (p) => { p.studio.request.modelProposal = { status: 'accepted', modelId: 'M11' }; });
  { const 컷표 = (await 도구.만들기(ws, 옛.번호)).컷표; assert.equal(컷표.의뢰.방향, null); assert.equal(컷표.의뢰.모델.id, 'M11'); assert.deepEqual(Object.keys(컷표.인물), [컷표.의뢰.모델.이름]); }
});
test('만들기: 다른 주문의 기록이나 링크가 든 폴더면 아무것도 쓰지 않는다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 방 = path.join(보관, o.번호), 편 = path.join(방, '편_20261201');
  const 그대로 = async (글) => { const 앞 = 속목록(방); await assert.rejects(도구.만들기(ws, o.번호, { 실행: true }), 글); assert.deepEqual(속목록(방), 앞); };
  쓰기(path.join(편, '컷표.json'), { 틀: 2, detail: [] }); await 그대로(/「의뢰」 칸이 없어/);
  쓰기(path.join(편, '컷표.json'), { 의뢰: { 번호: 'P-1111-AAAA', 프로젝트: o.id } }); await 그대로(/다른 주문의 기록/);
  쓰기(path.join(편, '컷표.json'), { 의뢰: { 번호: o.번호, 프로젝트: o.id } });
  쓰기(path.join(편, '앱연결.json'), { 번호: 'P-1111-AAAA', 프로젝트: o.id }); await 그대로(/앱연결\.json의 번호/);
  쓰기(path.join(편, '앱연결.json'), { 번호: o.번호, 프로젝트: o.id, 서버: 'a' });
  쓰기(path.join(편, '손님승인.json'), { 번호: o.번호, 프로젝트: '00000000-0000-4000-8000-000000000009', 서버: 'a' }); await 그대로(/손님승인\.json의 프로젝트/);
  fs.rmSync(편, { recursive: true });
  const 남 = path.join(보관, '남의자리'); fs.mkdirSync(남, { recursive: true });
  fs.symlinkSync(남, 편, 'junction'); await 그대로(/링크가 있어/); fs.unlinkSync(편);
  fs.symlinkSync(남, path.join(방, '손님자료'), 'junction'); await 그대로(/링크가 있어/); fs.unlinkSync(path.join(방, '손님자료'));
  assert.deepEqual(목록(남), []);
  // 공개 저장소 안을 보관 폴더로 주면 시작하지 않는다. 보관 폴더 위 마디가 링크인 것은 괜찮다
  process.env.SYNK_PULSE_ORDERS = path.join(import.meta.dirname, '보관아님');
  try { await assert.rejects(도구.만들기(ws, o.번호), /공개 저장소 안/); } finally { process.env.SYNK_PULSE_ORDERS = 보관; }
  // 이 작업본이 아닌 다른 git 작업본 안이어도 같다(작업본의 .git은 폴더이거나 파일이다)
  const 다른작업본 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-repo-')); fs.writeFileSync(path.join(다른작업본, '.git'), 'gitdir: x'); process.env.SYNK_PULSE_ORDERS = path.join(다른작업본, 'a', 'orders');
  try { await assert.rejects(도구.만들기(ws, o.번호, { 실행: true }), /공개 저장소 안/); assert.deepEqual(목록(다른작업본), ['.git']); } finally { process.env.SYNK_PULSE_ORDERS = 보관; fs.rmSync(다른작업본, { recursive: true }); }
  const 윗링크 = path.join(os.tmpdir(), `synk-pulse-link-${process.pid}`); fs.symlinkSync(보관, 윗링크, 'junction');
  process.env.SYNK_PULSE_ORDERS = 윗링크;
  try { assert.equal((await 도구.만들기(ws, o.번호)).실행, false); } finally { process.env.SYNK_PULSE_ORDERS = 보관; fs.unlinkSync(윗링크); }
});
test('만들기: 의뢰서 답의 칸은 모두 갈 곳이 적혀 있다', async () => {
  const 서버 = fs.readFileSync(path.join(회사폴더, 'pulse-requests.mjs'), 'utf8');
  const { emptyRequestAnswers } = await import(new URL(`file:///${path.join(회사폴더, 'pulse-requests.mjs').replace(/\\/g, '/')}`).href);
  assert.ok(서버.length); const 칸들 = Object.keys(emptyRequestAnswers());
  assert.deepEqual(칸들.filter((칸) => !Object.hasOwn(도구.답자리, 칸)), []);
  assert.deepEqual(Object.keys(도구.답자리).filter((칸) => !칸들.includes(칸)), [], '앱에 없는 칸이 표에 남아 있다');
  assert.ok(Object.keys(의뢰답).every((칸) => Object.hasOwn(도구.답자리, 칸)));
});

// ───────── 올리기 ─────────
test('올리기: 글만 올리고, 바뀐 컷만 저장하고, 그림을 더하고, 빠진 컷은 숨긴다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o, (v) => v.detail.forEach((d) => { delete d.시작그림; }));
  const 봄 = await 올리기(ws, 편, { 실행: false });
  assert.deepEqual(상태들(봄), { C1: '새로', C2: '새로', C3: '새로' }); assert.equal((await o.읽기()).studio.scenes.length, 0); assert.equal(fs.existsSync(path.join(편, '앱연결.json')), false);
  await 올리기(ws, 편);
  let s = (await o.읽기()).studio.scenes;
  assert.deepEqual(s.map((x) => [x.title, x.revision, x.duration, x.visibility]), [['첫 모금', 1, 3, 'customer'], ['기포가 두 번', 1, 3.5, 'customer'], ['끝', 1, 4, 'customer']]);
  assert.deepEqual(연결(편).차례, s.map((x) => x.id)); assert.deepEqual(연결(편).보내는중, {});
  // 같은 컷표면 아무것도 저장하지 않는다
  const 앞 = (await o.읽기()).revision; assert.deepEqual(상태들(await 올리기(ws, 편)), { C1: '그대로', C2: '그대로', C3: '그대로' }); assert.equal((await o.읽기()).revision, 앞);
  // 그림
  고쳐쓰기(편, (v) => { v.detail[0].시작그림 = '정지/C1.png'; v.detail[1].시작그림 = '정지/C2.png'; v.detail[3].시작그림 = '정지/C3.png'; });
  await 올리기(ws, 편, { 그림: true });
  let p = await o.읽기(); const 자료수 = p.studio.assets.length;
  assert.ok(p.studio.scenes.every((x) => x.assetId && x.revision === 2));
  // 글만 고쳐 그림 없이 올려도 앱의 그림은 남는다
  고쳐쓰기(편, (v) => { v.detail[0].손님글 = '고친 설명'; });
  assert.deepEqual(상태들(await 올리기(ws, 편)), { C1: '바뀜', C2: '그대로', C3: '그대로' });
  p = await o.읽기(); assert.equal(p.studio.scenes[0].description, '고친 설명'); assert.ok(p.studio.scenes[0].assetId); assert.equal(p.studio.assets.length, 자료수);
  // 컷을 새로 끼우고, 빼고, 차례를 바꾼다 — 빠진 컷은 숨기고 그림과 글은 남긴다
  고쳐쓰기(편, (v) => { v.detail = [{ cut: 'C4', line: '새 컷', 손님글: '새로 끼운 컷', dur: 2, 시작그림: '정지/C1.png' }, v.detail[3], v.detail[0]]; v.소리.원고 = [['C1', '첫 모금이에요.']]; });
  const r = await 올리기(ws, 편, { 그림: true }); assert.deepEqual(상태들(r), { C4: '새로', C3: '그대로', C1: '그대로', C2: '숨김' });
  p = await o.읽기(); assert.deepEqual(p.studio.scenes.map((x) => [x.title, x.visibility]), [['새 컷', 'customer'], ['끝', 'customer'], ['첫 모금', 'customer'], ['기포가 두 번', 'internal']]);
  assert.ok(p.studio.scenes[3].assetId && p.studio.scenes[3].description); assert.equal(p.studio.assets.length, 자료수, '같은 그림을 다시 올렸다');
  // 컷표에 돌아온 컷은 같은 장면을 다시 쓴다
  고쳐쓰기(편, (v) => { v.detail.push({ cut: 'C2', line: '두 번 톡', 손님제목: '기포가 두 번', 손님글: '다시 넣은 컷', dur: 2, 시작그림: '정지/C2.png' }); });
  await 올리기(ws, 편, { 그림: true }); p = await o.읽기(); assert.equal(p.studio.scenes.length, 4); assert.equal(p.studio.scenes[3].visibility, 'customer');
});
test('올리기: 사람이 앱에서 고친 장면 · 그림 · 차례 · 숨김은 덮지 않고 멈춘다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o); await 올리기(ws, 편, { 그림: true });
  const 저장 = async (i, 더) => { const s = (await o.읽기()).studio.scenes[i]; return o.직원({ action: 'save_scene', ...Object.fromEntries(['id', 'title', 'description', 'narration', 'screenText', 'duration', 'visibility', 'assetId'].map((k) => [k, s[k]])), ...더 }); };
  const 안바뀜 = async (할일, 글) => { const 앞 = (await o.읽기()).revision, r = await 할일(); assert.match(r.멈춤.join('\n'), 글); assert.equal((await o.읽기()).revision, 앞, '멈췄는데 앱이 바뀌었다'); return r; };
  await 저장(0, { description: '직원이 고친 설명' });
  고쳐쓰기(편, (v) => { v.detail[3].손님글 = '컷표에서 고친 끝'; });
  const r = await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /C1: 앱에서 사람이 고쳤습니다[\s\S]*직원이 고친 설명/); assert.equal(상태들(r).C3, '바뀜');
  // 앱 값을 컷표에 옮겨 적으면 저장 없이 기록만 맞춘다
  고쳐쓰기(편, (v) => { v.detail[0].손님글 = '직원이 고친 설명'; });
  assert.equal(상태들(await 올리기(ws, 편, { 그림: true })).C1, '받아들임'); assert.equal((await o.읽기()).studio.scenes[0].revision, 2);
  // 덮으라고 적은 컷만 덮는다
  await 저장(1, { title: '직원 제목' }); await 저장(0, { title: '직원 제목 둘' });
  await 안바뀜(() => 올리기(ws, 편, { 그림: true, 덮기: ['C2'] }), /^C1: /);
  await 올리기(ws, 편, { 그림: true, 덮기: ['C1', 'C2'] }); assert.deepEqual((await o.읽기()).studio.scenes.map((s) => s.title), ['첫 모금', '기포가 두 번', '끝']);
  // 그림만 바꾼 것 — 글만 올리는 때에도 「앱에서 고침」이 풀리지 않아 다음 그림 올리기가 소리 없이 덮지 않는다
  const 새그림 = await o.올리기(그림(555), '직원그림.png'); await 저장(0, { assetId: 새그림 });
  await 올리기(ws, 편); assert.equal((await o.읽기()).studio.scenes[0].assetId, 새그림);
  await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /C1: [\s\S]*그림이 다름/);
  await 올리기(ws, 편, { 그림: true, 덮기: ['C1'] }); assert.notEqual((await o.읽기()).studio.scenes[0].assetId, 새그림);
  // 직원이 숨긴 장면
  await 저장(1, { visibility: 'internal' }); await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /C2: [\s\S]*보이기/); await 올리기(ws, 편, { 그림: true, 덮기: ['C2'] });
  // 차례: 직원이 더한 장면이 맨 뒤면 그대로 두고, 옮겼으면 멈춘다
  await o.직원({ action: 'save_scene', title: '직원 장면', description: '', narration: '', screenText: '', duration: 2, visibility: 'customer' });
  const 더함 = await 올리기(ws, 편, { 그림: true }); assert.deepEqual(더함.멈춤, []); assert.deepEqual(더함.계획.앱에만.map((s) => s.title), ['직원 장면']);
  const ids = (await o.읽기()).studio.scenes.map((s) => s.id), 옮긴 = [ids[0], ids[3], ids[1], ids[2]];
  await o.직원({ action: 'reorder_scenes', ids: 옮긴 });
  await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /차례: 앱에서 사람이/);
  await 올리기(ws, 편, { 그림: true, 덮기: ['차례'] }); assert.deepEqual((await o.읽기()).studio.scenes.map((s) => s.id), ids);
  // 빼려는 컷을 사람이 고쳤으면 숨기지 않는다
  await 저장(1, { narration: '직원이 쓴 말' }); 고쳐쓰기(편, (v) => { v.detail = [v.detail[0], v.detail[3]]; v.소리.원고.length = 1; });
  await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /C2: 컷표에서 빠져/);
  // 숨긴 장면을 사람이 고친 것은 컷이 컷표로 돌아올 때까지 잊지 않는다
  await 올리기(ws, 편, { 그림: true, 덮기: ['C2'] }); const 숨은 = async () => (await o.읽기()).studio.scenes.find((s) => s.id === ids[1]), 숨은자리 = (await o.읽기()).studio.scenes.findIndex((s) => s.id === ids[1]); assert.equal((await 숨은()).visibility, 'internal');
  await 저장(숨은자리, { description: '숨긴 뒤 직원이 고친 글' }); assert.deepEqual((await 올리기(ws, 편, { 그림: true })).멈춤, []);
  고쳐쓰기(편, (v) => { const 다 = 견본(o); v.detail = 다.detail; v.소리 = 다.소리; });
  await 안바뀜(() => 올리기(ws, 편, { 그림: true }), /C2: 앱에서 사람이 고쳤습니다[\s\S]*숨긴 뒤 직원이 고친 글/);
  // 직원이 먼저 숨기기만 하고 컷표에서도 뺀 컷은, 컷표로 돌아오면 멈추지 않고 다시 보인다
  await 올리기(ws, 편, { 그림: true, 덮기: ['C2', '차례'] }); await 저장((await o.읽기()).studio.scenes.findIndex((s) => s.id === ids[1]), { visibility: 'internal' }); 고쳐쓰기(편, (v) => { v.detail = [v.detail[0], v.detail[3]]; v.소리.원고.length = 1; });
  assert.equal(상태들(await 올리기(ws, 편, { 그림: true })).C2, '받아들임'); 고쳐쓰기(편, (v) => { const 다 = 견본(o); v.detail = 다.detail; v.소리 = 다.소리; }); assert.deepEqual((await 올리기(ws, 편, { 그림: true })).멈춤, []); assert.equal((await 숨은()).visibility, 'customer');
});
test('올리기: 어느 호출에서 끊겨도 다시 돌리면 장면과 자료가 겹치지 않는다', async () => {
  const f = await 회사(), ws = f.ws();
  // 몇 번째 저장을 보낸 뒤(또는 보내기 전) 응답이 끊긴 것처럼 만든다
  const 끊는 = (몇, 언제, 무엇 = 'save_scene') => { let n = 0; const w = Object.create(ws); w.post = async (p, body, ...a) => { if (body.action !== 무엇 || ++n !== 몇) return ws.post(p, body, ...a); if (언제 === '뒤') await ws.post(p, body, ...a); throw new Error('응답이 끊겼다'); }; return w; };
  const 제목 = async (o) => (await o.읽기()).studio.scenes.map((s) => s.title);
  const o = await f.주문(), 편 = 편짓기(o);
  await assert.rejects(올리기(끊는(2, '뒤'), 편, { 그림: true }), /끊겼다/); assert.deepEqual(Object.keys(연결(편).컷), ['C1']); assert.ok(연결(편).보내는중.C2); assert.equal((await 제목(o)).length, 2);
  const r = await 올리기(ws, 편, { 그림: true }); assert.match(r.알림.join(), /C2: 앞 실행의 저장/); assert.deepEqual(await 제목(o), ['첫 모금', '기포가 두 번', '끝']);
  assert.equal((await o.읽기()).studio.assets.filter((a) => a.sha256).length, 2 + 3, '방향 그림 둘과 컷 그림 셋뿐이어야 한다');
  // 보내기 전에 끊김 → 새로 만든다
  const o2 = await f.주문(), 편2 = 편짓기(o2); await assert.rejects(올리기(끊는(1, '전'), 편2), /끊겼다/); await 올리기(ws, 편2); assert.equal((await 제목(o2)).length, 3);
  // 고치는 저장: 닿지 않음 → 다시 보냄, 들어감 → 기록만, 그 뒤 사람이 고침 → 멈춤
  고쳐쓰기(편2, (v) => { v.detail[0].손님글 = '고침 하나'; }); await assert.rejects(올리기(끊는(1, '전'), 편2), /끊겼다/); await 올리기(ws, 편2); assert.equal((await o2.읽기()).studio.scenes[0].revision, 2);
  고쳐쓰기(편2, (v) => { v.detail[0].손님글 = '고침 둘'; }); await assert.rejects(올리기(끊는(1, '뒤'), 편2), /끊겼다/); await 올리기(ws, 편2); assert.equal((await o2.읽기()).studio.scenes[0].revision, 3); assert.deepEqual(연결(편2).보내는중, {});
  고쳐쓰기(편2, (v) => { v.detail[0].손님글 = '고침 셋'; }); await assert.rejects(올리기(끊는(1, '뒤'), 편2), /끊겼다/);
  const s = (await o2.읽기()).studio.scenes[0]; await o2.직원({ action: 'save_scene', id: s.id, title: '직원 제목', description: s.description, narration: s.narration, screenText: s.screenText, duration: s.duration, visibility: s.visibility });
  assert.match((await 올리기(ws, 편2)).멈춤.join(), /C1: 앱에서 사람이 고쳤습니다/);
  // 새 장면 응답이 끊긴 사이 직원도 장면을 만들면 고르지 않고 멈춘다 → --잇기
  const o3 = await f.주문(), 편3 = 편짓기(o3); await assert.rejects(올리기(끊는(1, '뒤'), 편3), /끊겼다/);
  await o3.직원({ action: 'save_scene', title: '직원 장면', description: '', narration: '', screenText: '', duration: 2, visibility: 'customer' });
  const 멈 = await 올리기(ws, 편3); assert.match(멈.멈춤.join(), /어느 장면이 그것인지/); assert.equal((await 제목(o3)).length, 2);
  const 내것 = (await o3.읽기()).studio.scenes[0].id; await 올리기(ws, 편3, { 잇기: [{ 장면: 내것, 컷: 'C1' }] });
  assert.deepEqual(await 제목(o3), ['첫 모금', '기포가 두 번', '끝', '직원 장면']); assert.equal(연결(편3).컷.C1.sceneId, 내것);
  // 다 올리기 전에 끊긴 사이 사람이 옮긴 차례도 덮지 않는다
  const o4 = await f.주문(), 편4 = 편짓기(o4); await assert.rejects(올리기(끊는(3, '전'), 편4), /끊겼다/); const 두장 = (await o4.읽기()).studio.scenes.map((s) => s.id); assert.equal(두장.length, 2);
  await o4.직원({ action: 'reorder_scenes', ids: [두장[1], 두장[0]] }); assert.match((await 올리기(ws, 편4)).멈춤.join(), /차례: 앱에서 사람이/); assert.deepEqual((await o4.읽기()).studio.scenes.map((s) => s.id), [두장[1], 두장[0]]);
  // 끊긴 저장이 다시 돌린 뒤에야 앱에 들어와도 장면이 둘이 되지 않는다
  const o5 = await f.주문(), 편5 = 편짓기(o5); let 늦은 = null; const 안간 = Object.create(ws); 안간.post = async (p, body) => { 늦은 ||= [p, body]; throw new Error('응답이 끊겼다'); };
  await assert.rejects(올리기(안간, 편5), /끊겼다/); let 본 = 0; const 늦는 = Object.create(ws); 늦는.get = async (p, ...a) => { if (/studio$/.test(p) && ++본 === 2) await ws.post(...늦은); return ws.get(p, ...a); };
  await assert.rejects(올리기(늦는, 편5), /뒤늦게 앱에 들어온/); assert.deepEqual(await 제목(o5), ['첫 모금']); assert.match((await 올리기(ws, 편5)).알림.join(), /C1: 앞 실행의 저장/); assert.deepEqual(await 제목(o5), ['첫 모금', '기포가 두 번', '끝']);
  // 끊긴 새 컷을 컷표에서 뺐으면 --잇기 새로=<컷>으로 흔적을 푼다
  const o6 = await f.주문(), 편6 = 편짓기(o6); await assert.rejects(올리기(끊는(3, '뒤'), 편6), /끊겼다/); await o6.직원({ action: 'save_scene', title: '직원 장면', description: '', narration: '', screenText: '', duration: 2, visibility: 'customer' });
  고쳐쓰기(편6, (v) => { v.detail.pop(); v.글자 = []; }); assert.match((await 올리기(ws, 편6)).멈춤.join(), /C3: 새 장면을 보내다 끊겼는데/); const 푼 = await 올리기(ws, 편6, { 잇기: [{ 장면: '새로', 컷: 'C3' }] }); assert.deepEqual([푼.멈춤, 푼.계획.앱에만.map((s) => s.title)], [[], ['끝', '직원 장면']]);
  // 컷표에서 뺀 컷의 끊긴 저장이 한참 뒤에 들어와도 다음 실행이 이어서 숨긴다
  const o7 = await f.주문(), 편7 = 편짓기(o7); let 셋째 = null, 몇 = 0; const 셋째끊김 = Object.create(ws); 셋째끊김.post = async (p, body, ...a) => { if (body.action === 'save_scene' && ++몇 === 3) { 셋째 = [p, body]; throw new Error('응답이 끊겼다'); } return ws.post(p, body, ...a); };
  await assert.rejects(올리기(셋째끊김, 편7), /끊겼다/); 고쳐쓰기(편7, (v) => { v.detail.pop(); v.글자 = []; });
  assert.deepEqual((await 올리기(ws, 편7)).멈춤, []); assert.ok(연결(편7).보내는중.C3, '늦게 들어올 저장의 흔적을 지웠다');
  await ws.post(...셋째); assert.match((await 올리기(ws, 편7)).알림.join(), /C3: 앞 실행의 저장/); assert.deepEqual((await o7.읽기()).studio.scenes.map((x) => [x.title, x.visibility === 'customer']), [['첫 모금', true], ['기포가 두 번', true], ['끝', false]]);
  // 끊긴 사이 직원이 그 장면에 그림을 붙였으면 보낸 그대로가 아니다 — 컷을 뺐어도 소리 없이 잇거나 숨기지 않고, 안내한 명령으로 잇는다
  const 새 = await 회사(), ws8 = 새.ws(), 끊는8 = (w => (몇) => { let n = 0; const x = Object.create(w); x.post = async (p, body, ...a) => { const r = await w.post(p, body, ...a); if (body.action === 'save_scene' && ++n === 몇) throw new Error('응답이 끊겼다'); return r; }; return x; })(ws8);
  const o8 = await 새.주문(), 편8 = 편짓기(o8), 사진 = 'https://example.com/staff.png'; await assert.rejects(올리기(끊는8(3), 편8), /끊겼다/); const 셋 = (await o8.읽기()).studio.scenes[2], 직원저장 = (s, 더) => o8.직원({ action: 'save_scene', id: s.id, title: s.title, description: s.description, narration: s.narration, screenText: s.screenText, duration: s.duration, visibility: s.visibility, ...더 });
  await 직원저장(셋, { imageUrl: 사진 }); 고쳐쓰기(편8, (v) => { v.detail.pop(); v.글자 = []; }); const 보임 = async (i) => (await o8.읽기()).studio.scenes[i].visibility;
  assert.match((await 올리기(ws8, 편8)).멈춤.join(), new RegExp(`C3: 새 장면을 보내다 끊겼는데[\\s\\S]*${셋.id}`)); const 짝 = [{ 장면: 셋.id, 컷: 'C3' }]; assert.match((await 올리기(ws8, 편8, { 잇기: 짝 })).멈춤.join(), /C3: 컷표에서 빠져/); assert.equal(await 보임(2), 'customer');
  assert.deepEqual((await 올리기(ws8, 편8, { 덮기: ['C3'] })).멈춤, []); assert.deepEqual([await 보임(2), (await o8.읽기()).studio.scenes[2].imageUrl], ['internal', 사진]);
  await 직원저장((await o8.읽기()).studio.scenes[1], { imageUrl: 사진 }); assert.deepEqual((await 올리기(ws8, 편8)).멈춤, []); 고쳐쓰기(편8, (v) => { v.detail.length = 1; v.소리.원고.length = 1; });
  assert.match((await 올리기(ws8, 편8)).멈춤.join(), /C2: 컷표에서 빠져/, '글만 올리는 사이 직원이 바꾼 그림도 고친 것이다'); assert.equal(await 보임(1), 'customer');
  // 그림은 앱에 들어갔는데 그 답만 끊겨도, 다시 돌리면 같은 그림을 또 올리지 않는다
  const o9 = await 새.주문(), 편9 = 편짓기(o9), 그림끊김 = Object.create(ws8); let 올린수 = 0; 그림끊김.fetch = async (주소, ...a) => { const r = await ws8.fetch(주소, ...a); if (/\/media$/.test(String(주소)) && ++올린수 === 2) throw new Error('응답이 끊겼다'); return r; };
  await assert.rejects(올리기(그림끊김, 편9, { 그림: true }), /끊겼다/); assert.deepEqual((await 올리기(ws8, 편9, { 그림: true })).멈춤, []); const 끝난 = (await o9.읽기()).studio, 지문들 = 끝난.assets.map((a) => a.sha256).filter(Boolean);
  assert.deepEqual([지문들.length, new Set(지문들).size], [2 + 3, 2 + 3], '방향 그림 둘과 컷 그림 셋뿐이어야 한다'); assert.deepEqual(끝난.scenes.map((s) => 끝난.assets.find((a) => a.id === s.assetId)?.sha256), ['C1', 'C2', 'C3'].map((x) => 해시(fs.readFileSync(path.join(편9, '정지', `${x}.png`)))));
  // 차례를 맞춘 응답이 끊겨도 다음 실행은 사람이 옮긴 것으로 보지 않는다
  고쳐쓰기(편3, (v) => { v.detail = [v.detail[3], v.detail[0], v.detail[1], v.detail[2]]; }); await assert.rejects(올리기(끊는(1, '뒤', 'reorder_scenes'), 편3), /끊겼다/);
  assert.deepEqual((await 올리기(ws, 편3)).멈춤, []); assert.equal((await 제목(o3))[0], '끝');
});
test('올리기: 같은 편을 겹쳐 돌리면 하나만 쓰고, 끝난 뒤에는 다시 돌릴 수 있다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o);
  const 둘 = await Promise.allSettled([올리기(ws, 편), 올리기(ws, 편), 도구.대조(ws, 편)]); assert.deepEqual(둘.map((x) => x.status), ['fulfilled', 'rejected', 'rejected']); for (const x of 둘.slice(1)) assert.match(x.reason.message, /다른 명령이 아직 돌고/);
  assert.equal((await o.읽기()).studio.scenes.length, 3); assert.deepEqual((await 올리기(ws, 편)).멈춤, []); assert.equal((await o.읽기()).studio.scenes.length, 3); await 도구.대조(ws, 편);
});
test('올리기: 다른 저장이 끼면 한 번 다시 견주고, 서버가 거절하면 그 글을 보이고 멈춘다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o);
  let 끼움 = 0; const 사이 = (몇번) => { const w = Object.create(ws); 끼움 = 0; w.post = async (p, body, ...a) => { if (body.action === 'save_scene' && 끼움 < 몇번) { 끼움++; await o.직원({ action: 'save_scene', title: `끼어든 장면 ${끼움}`, description: '', narration: '', screenText: '', duration: 1, visibility: 'internal' }, '대표'); } return ws.post(p, body, ...a); }; return w; };
  await 올리기(사이(1), 편); assert.deepEqual((await o.읽기()).studio.scenes.map((s) => s.title), ['첫 모금', '기포가 두 번', '끝', '끼어든 장면 1']);
  고쳐쓰기(편, (v) => { v.detail[0].손님글 = '또 고침'; }); await assert.rejects(올리기(사이(9), 편), (e) => e.status === 409);
  await 올리기(ws, 편); assert.equal((await o.읽기()).studio.scenes[0].description, '또 고침');
  // 자리 한도 — 서버도 409로 낸다. 다시 시도하지 않고 멈추며, 거기까지 올린 컷은 겹치지 않는다
  let 부름 = 0; const 꽉 = Object.create(ws); 꽉.post = async (p, body, ...a) => { if (body.action === 'save_scene' && ++부름 > 1) throw Object.assign(new Error('장면은 60개까지 둘 수 있습니다.'), { status: 409 }); return ws.post(p, body, ...a); };
  const o2 = await f.주문(), 편2 = 편짓기(o2); await assert.rejects(올리기(꽉, 편2), /60개까지/); assert.equal(부름, 2); await 올리기(ws, 편2); assert.equal((await o2.읽기()).studio.scenes.length, 3);
});
test('올리기: 연결 기록이 없는데 앱에 장면이 있으면 새로 만들지 않고, 이은 장면도 값이 다르면 덮지 않는다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o);
  await o.직원({ action: 'save_scene', title: '사람이 만든 첫 컷', description: '직접 쓴 설명', narration: '', screenText: '', duration: 3, visibility: 'customer' });
  await assert.rejects(올리기(ws, 편), /연결 기록\(앱연결\.json\)이 없는데[\s\S]*사람이 만든 첫 컷/); assert.equal((await o.읽기()).studio.scenes.length, 1);
  const id = (await o.읽기()).studio.scenes[0].id;
  await assert.rejects(올리기(ws, 편, { 잇기: [{ 장면: id, 컷: 'C9' }] }), /컷표에 없는 컷/);
  await assert.rejects(올리기(ws, 편, { 잇기: [{ 장면: id, 컷: 'C1' }], 검사: async () => { 고쳐쓰기(편, (v) => { v.한문장 = '잇는 사이 바뀐 컷표'; }); return []; } }), /컷표\.json이 바뀌어/); assert.equal(fs.existsSync(path.join(편, '앱연결.json')), false, '옛 컷 이름으로 짝을 적었다');
  const r = await 올리기(ws, 편, { 잇기: [{ 장면: id, 컷: 'C1' }] }); assert.match(r.멈춤.join(), /C1: 앱에서 사람이/); assert.equal((await o.읽기()).studio.scenes[0].title, '사람이 만든 첫 컷');
  await 올리기(ws, 편, { 덮기: ['C1'] }); assert.deepEqual((await o.읽기()).studio.scenes.map((s) => s.title), ['첫 모금', '기포가 두 번', '끝']);
});
test('올리기: 다른 주문의 편, 걸린 컷표, 허용 목록 밖 동작은 아무것도 보내지 않는다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 다른 = await f.주문(), 편 = 편짓기(o);
  const 앱모습 = async () => JSON.stringify((await Promise.all([o.읽기(), 다른.읽기()])).map((p) => [p.revision, p.studio.assets, p.studio.scenes])), 처음 = await 앱모습();
  const 안보냄 = async (할일, 글) => { await assert.rejects(할일, 글); assert.equal(await 앱모습(), 처음, '멈췄는데 장면이나 그림이 앱에 올라갔다'); };
  await 안보냄(올리기(ws, 편, { 검사: async () => ['[표] C1: 걸림'] }), /컷표 검사에 걸림/);
  // 검사기가 끝까지 돌았다고 볼 수 있을 때만 그 답을 쓴다
  const 걸린줄 = JSON.stringify([{ 항목: '틀', 컷: 'C1', 등급: '걸림', 글: '빈 칸' }]);
  const 줄글 = (...등급들) => JSON.stringify(등급들.map((등급) => ({ 항목: '틀', 컷: 'C1', 등급, 글: '빈 칸' }))), 확인줄 = 줄글('확인');
  assert.deepEqual([[0, '[]'], [0, 줄글('통과', '주의', '알림')], [2, 확인줄], [2, 줄글('통과', '확인')]].map(([코드, stdout]) => 도구.검사답({ 코드, stdout })), [[], [], [], []]); assert.deepEqual(도구.검사답({ 코드: 1, stdout: 줄글('확인', '걸림') }), ['[틀] C1: 빈 칸']); assert.deepEqual(도구.검사답({ 코드: 1, stdout: 걸린줄 }), ['[틀] C1: 빈 칸']);
  for (const r of [{ 코드: 3, stdout: '[]' }, { 코드: 2, stdout: '[]' }, { 코드: 0, stdout: 확인줄 }, { 코드: 1, stdout: 확인줄 }, { 코드: 2, stdout: 걸린줄 }, { 코드: 2, stdout: 줄글('통과') }, { 코드: 0, stdout: 줄글('모름') }, { 코드: 1, stdout: '[]' }, { 코드: 0, stdout: 걸린줄 }, { 코드: 'ETIMEDOUT', stdout: '[]' }, { 코드: 0, stdout: '{}' }, { 코드: 0, stdout: '' }]) assert.match(도구.검사답(r).join(), /돌리지 못했습니다/);
  // 검사가 본 컷표와 올리는 컷표가 다르면 보내지 않는다
  for (const 그림까지 of [false, true]) await 안보냄(올리기(ws, 편, { 그림: 그림까지, 검사: async () => { 고쳐쓰기(편, (v) => { v.detail[0].손님글 = `검사하는 사이 바뀐 글 ${그림까지}`; }); return []; } }), /검사하는 사이 컷표\.json이 바뀌어/);
  assert.equal(fs.existsSync(path.join(편, '앱연결.json')), false);
  // 다른 주문의 편으로 가는 링크는 풀기 전에 본다
  const 다른편 = 편짓기(다른), 링크 = path.join(보관, o.번호, '편_20261231'); fs.symlinkSync(다른편, 링크, 'junction'); for (const 할일 of [() => 올리기(ws, 링크), () => 도구.의견(ws, 링크), () => 도구.대조(ws, 링크)]) await 안보냄(할일(), /링크로 편을 열 수 없습니다/); fs.unlinkSync(링크);
  고쳐쓰기(편, (v) => { v.의뢰.프로젝트 = 다른.id; }); await 안보냄(올리기(ws, 편), /이 주문이 아닙니다/);
  고쳐쓰기(편, (v) => { v.의뢰.번호 = 다른.번호; }); await 안보냄(올리기(ws, 편), /다른 주문의 기록/);
  고쳐쓰기(편, (v) => { delete v.의뢰; }); await 안보냄(올리기(ws, 편), /「의뢰」 칸이 없거나/);
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pulse-out-')); try { 쓰기(path.join(밖, '컷표.json'), 견본(o)); await 안보냄(올리기(ws, 밖), /주문 보관 폴더 안의 편 폴더가 아닙니다/); } finally { fs.rmSync(밖, { recursive: true, force: true }); }
  let 부름 = 0; const 세는 = { ...ws, post: async () => { 부름++; return {}; } }, 앱 = 도구.앱(세는, { 번호: o.번호, 프로젝트: o.id });
  for (const action of ['draft_submit', 'draft_release', 'draft_return', 'send_draft', 'propose_direction', 'propose_model', 'payment_confirm', 'payment_cancel', 'approve_draft', undefined]) await assert.rejects(앱.쓰기({ action }), /부르지 않는 동작/);
  assert.equal(부름, 0); assert.deepEqual(도구.허용동작, ['save_scene', 'reorder_scenes']); assert.throws(() => { 도구.허용동작.push('draft_submit'); });
});

// ───────── 의견 · 대조 ─────────
/** 그림까지 올린 주문을 결제 · 승인까지 보낸다. */
async function 승인된(f, 고침) {
  const ws = f.ws(), o = await f.주문(), 편 = 편짓기(o, 고침);
  await 올리기(ws, 편, { 그림: true }); await o.직원({ action: 'payment_confirm' }, '대표'); await o.판보내기(); await o.손님동작({ action: 'approve_draft', round: 1, terms: true });
  return { ws, o, 편 };
}
const 걸림들 = (r) => r.항목.filter((x) => x.등급 === '걸림').map((x) => `${x.컷}: ${x.글}`);
test('의견: 판마다 손님 의견을 컷 이름으로 받고, 덜 채운 다음 컷표에서도 멈추지 않는다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o); await 올리기(ws, 편, { 그림: true });
  assert.deepEqual((await 도구.의견(ws, 편)).판들, []);
  await o.직원({ action: 'payment_confirm' }, '대표'); const 판 = await o.판보내기();
  await o.손님동작({ action: 'submit_draft_review', round: 1, items: 판.scenes.map((s, i) => ({ sceneId: s.id, status: i ? 'confirmed' : 'changes', text: i ? '' : '병을 더 크게 보여 주세요' })) });
  고쳐쓰기(편, (v) => { v.detail.push({ cut: 'C5', line: '아직 못 쓴 컷' }); });
  const r = await 도구.의견(ws, 편); assert.equal(r.판들.length, 1);
  assert.deepEqual(r.판들[0].컷.map((x) => [x.컷, x.상태, x.글]), [['C1', 'changes', '병을 더 크게 보여 주세요'], ['C2', 'confirmed', ''], ['C3', 'confirmed', '']]);
  assert.deepEqual(읽기(path.join(편, '손님판', '판1.json')).장면.map((s) => s.컷), ['C1', 'C2', 'C3']);
  assert.ok(!fs.readFileSync(path.join(편, '손님의견', '판1.json'), 'utf8').includes('김합성'), '의견 파일에 손님 이름이 남았다');
});
test('대조: 승인한 판을 굳히고, 글 · 그림 · 차례 · 컷이 달라지면 걸린다', async () => {
  const f = await 회사(), { ws, o, 편 } = await 승인된(f);
  const r = await 도구.대조(ws, 편); assert.deepEqual(r.항목, []); assert.equal(r.굳힘, true); assert.equal(r.판, 1);
  const 원본 = fs.readFileSync(path.join(편, '컷표.json'), 'utf8'); assert.deepEqual(읽기(path.join(편, '손님승인.json')).차례, ['C1', 'C2', 'C3']);
  const 봄 = async (고침) => { 고쳐쓰기(편, 고침); const 줄 = (await 도구.대조(ws, 편)).항목; fs.writeFileSync(path.join(편, '컷표.json'), 원본); return 줄; };
  const 걸 = async (고침, 글) => { const 줄 = (await 봄(고침)).filter((x) => x.등급 === '걸림'); assert.match(줄.map((x) => `${x.컷}: ${x.글}`).join('\n'), 글); };
  await 걸((v) => { v.detail[0].손님글 = '다른 설명'; }, /C1: 설명이 손님이 승인한 것과 다릅니다/);
  await 걸((v) => { v.소리.원고[0][1] = '첫 모금입니다.'; }, /C1: 내레이션이/);
  await 걸((v) => { v.글자[0].글 = '세 번 톡.'; }, /C3: 화면 글자가/);
  await 걸((v) => { v.detail[0].시작그림 = '정지/C3.png'; }, /C1: 시작 그림이 손님이 승인한 그림과/);
  await 걸((v) => { v.detail.push(v.detail.shift()); }, /차례: 컷의 차례가/);
  await 걸((v) => { v.detail.pop(); v.글자 = []; }, /C3: 승인한 1판에 있던 컷이/);
  await 걸((v) => { v.detail.push({ cut: 'C9', line: '새', dur: 1, 시작그림: '정지/C1.png' }); }, /C9: 승인한 1판에 없던 컷/);
  await 걸((v) => { v.글자.push({ 글: '몰래 넣은 글', 어디: '끝 화면' }); }, /글자: 글자 「몰래 넣은 글」/);
  const 길이 = await 봄((v) => { v.detail[0].dur = 4; }); assert.deepEqual(길이.map((x) => [x.컷, x.등급]), [['C1', '주의']]);
  assert.deepEqual(await 봄((v) => { v.detail[0].dur = 3.4; v.detail.splice(1, 0, { cut: 'C1', line: '뒤 토막', dur: 0.1, 시작그림: '정지/C1.png' }); }), [], '같은 손님 그림으로 토막 내는 일은 걸리지 않는다');
  // 굳힌 뒤 컷을 다른 장면에 다시 이으면 다시 굳힐 때까지 굽기 전 대조가 걸린다
  const 기록 = 연결(편), 바꾼 = structuredClone(기록); [바꾼.컷.C1.sceneId, 바꾼.컷.C2.sceneId] = [기록.컷.C2.sceneId, 기록.컷.C1.sceneId]; 쓰기(path.join(편, '앱연결.json'), 바꾼);
  const 옮김 = 도구.옮김표(읽기(path.join(편, '컷표.json')), { 편, 그림: true }), 승인 = 읽기(path.join(편, '손님승인.json'));
  assert.deepEqual(도구.견주기(옮김, 바꾼, 승인).map((x) => x.컷), ['C1', 'C2']); assert.deepEqual(도구.견주기(옮김, 기록, 승인), []); 쓰기(path.join(편, '앱연결.json'), 기록);
  // 서버의 지금 상태
  const 서버봄 = async () => 도구.서버상태(await o.읽기('담당'), 승인, ws.base).map((x) => `${x.등급} ${x.글}`).join('\n'); assert.equal(await 서버봄(), '');
  await o.직원({ action: 'payment_cancel', note: '시험 취소' }, '대표'); assert.match(await 서버봄(), /걸림 결제가 확인 상태가/); await o.직원({ action: 'payment_confirm' }, '대표');
  const 요청 = async () => (await o.직원({ action: 'draft_submit', oneLine: '고친 판', note: '' })).studio.request.pendingRound.id, 기다림 = await 요청(); assert.match(await 서버봄(), /걸림 대표 검수를 기다리는/);
  await o.직원({ action: 'draft_return', pendingId: 기다림, note: '다시' }, '대표'); assert.match(await 서버봄(), /^주의 대표가 돌려보낸/);
  // 뒤의 글 콘티 판은 손님이 확인해도 걸림이 남고, 새 장면 이미지 판 승인으로 풀린다
  고쳐쓰기(편, (v) => { v.detail[0].손님글 = '고친 첫 컷'; }); await 올리기(ws, 편, { 그림: true });
  assert.equal((await o.판보내기('고친 글', { kind: 'script' })).kind, 'script'); assert.match(await 서버봄(), /걸림 승인한 1판 뒤에 2판\(글 콘티\)/); await o.손님동작({ action: 'approve_draft', round: 2 }); assert.match(await 서버봄(), /걸림 승인한 1판 뒤에 2판\(글 콘티\)/, '글 콘티를 확인받은 것만으로 풀렸다');
  await o.직원({ action: 'draft_release', pendingId: await 요청() }, '대표'); assert.match(await 서버봄(), /걸림 승인한 1판 뒤에 3판\(장면 이미지\)/); assert.match(걸림들(await 도구.대조(ws, 편)).join('\n'), /C1: 설명이/);
  await o.손님동작({ action: 'approve_draft', round: 3, terms: true }); assert.match(await 서버봄(), /3판을 승인했는데 굳힌 것은 1판/);
  const 다시 = await 도구.대조(ws, 편); assert.deepEqual(다시.항목, []); assert.equal(다시.판, 3); assert.equal(읽기(path.join(편, '손님승인_판1.json')).판, 1);
});
test('대조: 장면을 처음 이은 뒤 직원이 앱에서 차례를 바꾸면 소리 없이 되돌리지 않는다', async () => {
  const f = await 회사(), { ws, o, 편 } = await 승인된(f), 칸들 = 연결(편).컷, 잇기 = Object.entries(칸들).map(([컷, 칸]) => ({ 장면: 칸.sceneId, 컷 }));
  fs.rmSync(path.join(편, '앱연결.json')); assert.equal((await 도구.대조(ws, 편, { 잇기 })).굳힘, true); const 앱의 = async () => (await o.읽기()).studio.scenes.map((s) => s.id), 처음 = await 앱의();
  const 바꾼 = [처음[1], 처음[0], ...처음.slice(2)]; await o.직원({ action: 'reorder_scenes', ids: 바꾼 }); assert.match((await 올리기(ws, 편)).멈춤.join(), /차례: 앱에서 사람이/); assert.deepEqual(await 앱의(), 바꾼);
  // 이으면서 바로 올려도 같다. 한 번 맞춘 뒤에는 컷표에서 바꾼 차례를 그대로 올린다
  fs.rmSync(path.join(편, '앱연결.json')); assert.match((await 올리기(ws, 편, { 잇기 })).멈춤.join(), /차례: 앱에서 사람이 둔/); assert.deepEqual(await 앱의(), 바꾼);
  const 덮기 = ['차례', 'C1', 'C2', 'C3']; assert.deepEqual((await 올리기(ws, 편, { 덮기 })).멈춤, []); assert.deepEqual(await 앱의(), 처음); assert.deepEqual(연결(편).차례, 처음);
  // 도구가 맞춘 장면이 이미 있어도, 손으로 더 이은 장면의 차례는 사람이 둔 것이다
  const 일부 = 연결(편); 일부.컷 = { C1: 일부.컷.C1 }; 일부.차례 = [처음[0]]; fs.writeFileSync(path.join(편, '앱연결.json'), JSON.stringify(일부)); assert.equal((await 도구.대조(ws, 편, { 잇기: 잇기.filter((x) => x.컷 !== 'C1') })).굳힘, true);
  const 또바꾼 = [처음[0], 처음[2], 처음[1]]; await o.직원({ action: 'reorder_scenes', ids: 또바꾼 }); assert.match((await 올리기(ws, 편)).멈춤.join(), /차례: 앱에서 사람이/); assert.deepEqual(await 앱의(), 또바꾼);
});
test('대조: 컷표에 없는 장면이 승인 판에 있으면 굳히지 않고, 컷으로 옮겨 이은 뒤에 굳는다', async () => {
  const f = await 회사(), ws = f.ws(), o = await f.주문(), 편 = 편짓기(o); await 올리기(ws, 편, { 그림: true });
  const a = await o.올리기(그림(777), '직원.png'); await o.직원({ action: 'save_scene', title: '직원 장면', description: '직원이 더한 장면', narration: '', screenText: '', duration: 2, visibility: 'customer', assetId: a });
  assert.match(걸림들(await 도구.대조(ws, 편)).join('\n'), /승인하기 전/);
  await o.직원({ action: 'payment_confirm' }, '대표'); await o.판보내기(); await o.손님동작({ action: 'approve_draft', round: 1, terms: true });
  const r = await 도구.대조(ws, 편); assert.equal(r.굳힘, false); assert.match(걸림들(r).join('\n'), /이어지지 않은 장면[\s\S]*직원 장면/); assert.equal(fs.existsSync(path.join(편, '손님승인.json')), false);
  쓰기(path.join(편, '정지', 'C4.png'), 그림(777)); 고쳐쓰기(편, (v) => { v.detail.push({ cut: 'C4', line: '직원 장면', 손님글: '직원이 더한 장면', dur: 2, 시작그림: '정지/C4.png' }); });
  const id = (await o.읽기()).studio.scenes.at(-1).id, 앞연결 = fs.readFileSync(path.join(편, '앱연결.json'), 'utf8');
  // 굳히지 못하면 이으라고 준 짝도 적지 않는다
  const 못굳힘 = await 도구.대조(ws, 편, { 잇기: [{ 장면: 연결(편).컷.C1.sceneId, 컷: 'C1' }] }); assert.equal(못굳힘.굳힘, false); assert.match(걸림들(못굳힘).join('\n'), /짝도 적지 않았습니다/); assert.equal(fs.readFileSync(path.join(편, '앱연결.json'), 'utf8'), 앞연결);
  await assert.rejects(도구.대조(ws, 편, { 잇기: [{ 장면: id, 컷: 'C1' }, { 장면: 'x', 컷: 'C4' }] }), /--잇기를 다시/); assert.equal(fs.readFileSync(path.join(편, '앱연결.json'), 'utf8'), 앞연결);
  const 뒤 = await 도구.대조(ws, 편, { 잇기: [{ 장면: id, 컷: 'C4' }] }); assert.equal(뒤.굳힘, true); assert.deepEqual(뒤.항목, []);
});

// ───────── 낼 판 견주기 ─────────
test('낼 판: 그림 · 대사 · 글자가 승인 판과 다르면 걸리고, 굽지 않는 말은 편집에서 넣을 말로 보인다', async () => {
  // C20은 C2와 이름이 겹치는 다른 컷이다
  const f = await 회사(), { ws, 편 } = await 승인된(f, (v, 편) => { v.detail.push({ cut: 'C20', line: '덧', 손님글: '덧붙인 컷', dur: 1, 시작그림: '정지/C20.png' }); 쓰기(path.join(편, '정지', 'C20.png'), 그림(120)); }); await 도구.대조(ws, 편);
  const 옮김 = 도구.옮김표(읽기(path.join(편, '컷표.json')), { 편, 그림: true }), 승인 = 읽기(path.join(편, '손님승인.json')), 지문 = (컷) => 승인.컷[컷].그림지문;
  const 판 = (이름, 컷들, 더 = {}) => ({ 판: 이름, 컷들, 소리만: false, 시작지문: 컷들.length ? 지문(컷들[0]) : '', 시작글: '', 발화: [], 발성따옴표: [], 따옴표글: [], 말지시: false, 탈: [], 재료: [], ...더 });
  const 봄 = (판들, 편지시문 = {}) => 도구.판견주기({ 판들, 편지시문 }, 옮김, 승인, 편);
  const 걸 = (판들, 글, 편지시문) => assert.match(봄(판들, 편지시문).filter((x) => x.등급 === '걸림').map((x) => `${x.컷}: ${x.글}`).join('\n'), 글);
  const 통과 = (판들, 편지시문) => { const 줄 = 봄(판들, 편지시문); assert.deepEqual(줄.filter((x) => x.등급 === '걸림'), []); return 줄; };
  걸([], /견줄 판이 없습니다/);
  assert.deepEqual(통과([판('C1', ['C1'])]).map((x) => x.글), ['편집에서 넣을 말(굽는 판에는 없음): 「첫 모금이에요.」']);
  통과([판('C1', ['C1'], { 발화: ['첫 모금이에요'], 말지시: true })]); 통과([판('C1b', ['C1'])]);
  걸([판('C1', ['C1'], { 시작지문: 지문('C3') })], /C1: 시작 그림이 손님이 승인한 C1 그림과 다릅니다/); 걸([판('C1', ['C1'], { 시작지문: '' })], /시작 그림\(1_시작\)이 없습니다/);
  걸([판('C1', ['C1'], { 발화: ['모금이에요'] })], /C1: 말이 손님이 승인한/); 걸([판('C1', ['C1'], { 발화: ['첫 모금이에요', '오늘만 할인'] })], /C1: 말이/);
  걸([판('C1', ['C1'], { 말지시: true })], /DIALOGUE 줄이 없습니다/); 걸([판('C1', ['C1'], { 발화: ['첫 모금이에요'], 발성따옴표: ['두 모금이에요'] })], /다릅니다/);
  걸([판('C1', ['C1'], { 탈: ['DIALOGUE 줄에 다른 글'] })], /DIALOGUE 줄에 다른 글/); 통과([판('C1', ['C1'], { 그림없음: true, 시작지문: '' })]);
  통과([판('C3', ['C3'], { 따옴표글: ['두 번  톡.'] })]); 걸([판('C3', ['C3'], { 따옴표글: ['두 번 톡'] })], /화면 글자에 없습니다/); 걸([판('C1', ['C1'], { 따옴표글: ['두 번 톡.'] })], /C1 화면 글자에 없습니다/);
  // 한 컷의 두 토막 — 나눠 말해도 되고, 이번 꾸러미에 없는 토막은 편의 지시문에서 잇는다
  쓰기(path.join(편, '받음', '_받음.json'), Object.fromEntries([['C2', 'C2'], ['C1', 'C1'], ['C20', 'C20'], ['C2b', 'C2'], ['C2__2', 'C2', 그림(555)], ['C2__3', 'C2', null]].map(([이름, 컷, 시작]) => [`작업-${이름}`, { 판: 이름.split('__')[0], 파일: `${이름}.mp4`, 소스: [['지시문.txt', '0'], ...(시작 === null ? [] : [['1_시작.png', 시작 ? 해시(시작) : 지문(컷)]])] }]))); for (const [i, 이름] of ['C2__2', 'C2__3', 'C2옛판'].entries()) 쓰기(path.join(편, '받음', `${이름}_끝.png`), 그림(904 + i)); 쓰기(path.join(편, '받음', 'C20_끝.png'), 그림(902)); 쓰기(path.join(편, '받음', 'C2b_끝.png'), 그림(903)); 쓰기(path.join(편, '받음', 'C2_끝.png'), 그림(900)); 쓰기(path.join(편, '받음', 'C1_끝.png'), 그림(901));
  const 이은 = (컷) => ({ 시작지문: 해시(fs.readFileSync(path.join(편, '받음', `${컷}_끝.png`))), 시작글: `받음/${컷}_끝.png` });
  const 앞 = 판('C2', ['C2'], { 발화: ['기포가 두 번 터져요.'] }), 뒤 = 판('C2뒤', ['C2'], { 발화: ['톡, 톡.'], ...이은('C2') });
  assert.deepEqual(통과([앞, 뒤]), []); 통과([뒤], { C2: 앞 }); 걸([뒤], /C2뒤: 말이/, { C2: { 발화: ['기포가 세 번 터져요.'] } }); 걸([판('C2', ['C2'], { 발화: ['기포가 세 번 터져요.'] }), 뒤], /C2: 말이/);
  통과([뒤, 판('C2', ['C2'])], {}); 걸([앞, { ...뒤, ...이은('C1') }], /바로 앞 토막\(C2\)이 아니라 C1/); 걸([앞, { ...뒤, ...이은('C20') }], /바로 앞 토막\(C2\)이 아니라 C20/); 통과([앞, { ...뒤, ...이은('C2b') }]); 걸([앞, { ...앞, 발화: ['기포가 두 번 터져요.'] }], /C2: 꾸러미에 같은 이름의 판이 둘/); 걸([앞, { ...뒤, 시작글: '받음/모름.png' }], /C2뒤: /);
  // 앞 토막이 옛 그림에서 나왔거나, 어느 영상의 끝 장면인지 모르면 이어 쓰지 못한다
  걸([앞, { ...뒤, ...이은('C2__2') }], /C2__2\.mp4이 손님이 지금 승인한 C2 그림에서 나온 것이 아닙니다/); 걸([앞, { ...뒤, ...이은('C2__3') }], /나온 것이 아닙니다/); 걸([앞, { ...뒤, ...이은('C2옛판') }], /어느 영상의 끝 장면인지 찾지 못했습니다/);
  걸([{ ...앞, ...이은('C2') }, 뒤], /C2: 시작 그림이 손님이 승인한 C2/); 통과([앞, 판('C2뒤', ['C2'], { 발화: ['톡, 톡.'] })]);
  // 대안 판은 원래 판 자리에 넣어 본다
  걸([앞, 뒤, 판('C2b', ['C2'], { 발화: ['기포가 스무 번 터져요.'] })], /^C2b: 말이/m); 통과([앞, 뒤, 판('C2b', ['C2'], { 발화: ['기포가 두 번 터져요.'] })]);
  // 토막마다 대안이 있으면 나올 수 있는 짝을 모두 본다 — 따로는 맞아도 함께 이으면 같은 말을 두 번 하는 판
  const 말둘 = ['기포가 두 번 터져요.', '톡, 톡.']; 통과([앞, 뒤, 판('C2b', ['C2'], { 발화: 말둘.slice(0, 1) }), { ...뒤, 판: 'C2뒤b' }]);
  걸([앞, 뒤, 판('C2b', ['C2'], { 발화: 말둘 })], /^C2b: 말이/m); 걸([앞, { ...뒤, 발화: [] }, 판('C2b', ['C2'], { 발화: 말둘 }), { ...뒤, 판: 'C2뒤b' }], /^C2b: 말이[\s\S]*^C2뒤b: 말이/m);
  // 이번에 내지 않는 같은 꾸러미의 대안 판과 이은 말도 본다 — 하나씩 내면 저마다 원래 판과만 맞는 판
  const 다른 = (낼, 다른대안) => 도구.판견주기({ 판들: [낼], 편지시문: { C2: 앞, C2뒤: { 발화: [] } }, 다른대안 }, 옮김, 승인, 편).filter((x) => x.등급 === '걸림').map((x) => `${x.컷}: ${x.글}`).join('\n'), 대안앞 = 판('C2b', ['C2'], { 발화: 말둘 }), 대안뒤 = { ...뒤, 판: 'C2뒤b' };
  assert.deepEqual([다른(대안앞, []), 다른(대안뒤, [])], ['', '']); assert.match(다른(대안앞, [대안뒤]), /^C2b: 말이/); assert.match(다른(대안뒤, [대안앞]), /^C2뒤b: 말이/); assert.equal(다른(대안앞, [{ ...대안뒤, 발화: [] }]), '');
  // 이름으로 어느 토막의 대안인지 모르면 첫 토막으로 짐작하지 않는다. 토막이 하나뿐인 컷은 이름이 달라도 된다
  걸([앞, 뒤, 판('X2', ['C2'], { 발화: ['기포가 두 번 터져요.'] })], /^X2: C2의 어느 토막 대신 굽는 판인지/m); 통과([판('새로', ['C1'])]);
  걸([앞, 뒤, ...Array.from({ length: 600 }, (_, i) => ({ ...뒤, 판: `C2뒤b${i}` }))], /대안 판이 너무 많아/);
  // 셋째 토막은 첫 토막까지 거슬러 본다
  const 세토막 = { ...옮김, 컷들: 옮김.컷들.map((컷) => (컷.이름 === 'C2' ? { ...컷, 토막들: [...컷.토막들, { cut: 'C2', 판: 'C2셋', 시작그림: '받음/C2뒤_끝.png' }] } : 컷)) }, 셋째 = () => 도구.판견주기({ 판들: [앞, { ...뒤, 발화: [] }, 판('C2셋', ['C2'], { 발화: ['톡, 톡.'], ...이은('C2뒤') })], 편지시문: {} }, 세토막, 승인, 편).filter((x) => x.등급 === '걸림').map((x) => `${x.컷}: ${x.글}`).join('\n');
  쓰기(path.join(편, '받음', 'C2뒤_끝.png'), 그림(907)); const 장부 = path.join(편, '받음', '_받음.json'), 받은 = 읽기(장부), 둘째 = (시작) => 쓰기(장부, { ...받은, 둘째: { 판: 'C2뒤', 파일: 'C2뒤.mp4', 소스: [['1_시작.png', 시작]] } });
  둘째(이은('C2').시작지문); assert.equal(셋째(), ''); 쓰기(path.join(편, '받음', 'A_끝.png'), 그림(900)); 쓰기(장부, { ...읽기(장부), 딴것: { 판: 'C1', 파일: 'A.mp4', 소스: [['1_시작.png', 지문('C1')]] } }); assert.equal(셋째(), '', '같은 그림이 다른 영상의 이름으로도 있다'); fs.rmSync(path.join(편, '받음', 'A_끝.png')); 둘째(이은('C2__2').시작지문); assert.match(셋째(), /C2셋: .*C2__2\.mp4이 손님이 지금 승인한/); 둘째(해시(그림(1))); assert.match(셋째(), /C2셋: .*C2뒤\.mp4이 손님이 지금 승인한/); 쓰기(장부, 받은);
  // 한 판이 두 컷을 담고 뒤 컷을 이어 구우면, 앞 판의 시작 그림은 첫 컷의 것이다
  const 묶인 = { ...옮김, 컷들: 옮김.컷들.map((컷) => (컷.이름 === 'C1' ? { ...컷, 토막들: [{ cut: 'C1', 판: 'C2' }] } : 컷)) }, 묶음걸림 = () => 도구.판견주기({ 판들: [{ ...앞, 컷들: ['C1', 'C2'], 시작지문: 지문('C1'), 발화: ['첫 모금이에요.', 말둘[0]] }, 뒤], 편지시문: {} }, 묶인, 승인, 편).filter((x) => x.등급 === '걸림');
  assert.equal(묶음걸림().length, 1, 'C2 그림에서 시작한 옛 영상은 묶인 판의 앞 토막이 아니다'); 쓰기(장부, { 하나: { 판: 'C2', 파일: 'C2.mp4', 소스: [['1_시작.png', 지문('C1')]] } }); assert.deepEqual(묶음걸림(), []); 쓰기(장부, 받은);
  // 목소리만 받는 판
  통과([판('목소리', [], { 소리만: true, 시작지문: '', 발화: ['첫 모금이에요.', '톡, 톡.'] })]); 걸([판('목소리', [], { 소리만: true, 시작지문: '', 발화: ['없는 말'] })], /목소리: 말이/); 걸([판('목소리', [], { 소리만: true, 시작지문: 지문('C1'), 발화: ['첫 모금이에요.'] })], /목소리: 목소리만 받는 판에 시작 그림/);
  걸([판('모름', [])], /어느 컷의 판인지/); assert.ok(봄([판('C1', ['C1'], { 재료: ['2_끝.png'] })]).some((x) => x.등급 === '알림' && /2_끝\.png/.test(x.글)));
});
test('굽기 전 대조: 굳힌 것이 없거나 서버에 닿지 않으면 통과로 끝나지 않는다', async () => {
  const f = await 회사(), { ws, o, 편 } = await 승인된(f), 앞환경 = { ...process.env };
  const 돌림 = async (...더) => { const 줄 = []; const 코드 = await 도구.main(['대조', 편, '--json', '--검사', ...더], (글) => 줄.push(글)); return { 코드, ...JSON.parse(줄.join('')) }; };
  process.env.SYNK_PULSE_COMPANY_ORIGIN = f.base; process.env.SYNK_WORKSPACE_SESSION = ws.headers().cookie;
  try {
    assert.match(걸림들(await 돌림()).join(), /손님승인\.json이 없음/); assert.equal(fs.existsSync(path.join(편, '손님승인.json')), false, '검사가 굳혔다');
    await 도구.대조(ws, 편);
    const 좋음 = await 돌림(); assert.equal(좋음.코드, 0); assert.deepEqual(좋음.항목, []); assert.equal(좋음.서버확인, true);
    // 모든 것이 맞는 주문에서 주소만 바꾼다. 로컬 시험 주소가 아니면 묻지도 않고 걸린다
    process.env.SYNK_PULSE_COMPANY_ORIGIN = 'https://example.com'; const 딴주소 = await 돌림(); assert.equal(딴주소.코드, 1); assert.match(걸림들(딴주소).join(), /로컬 시험 서버 주소/); process.env.SYNK_PULSE_COMPANY_ORIGIN = f.base;
    // 서버만 본 것을 컷표까지 같다고 말하지 않는다
    const 말 = []; assert.equal(await 도구.main(['대조', 편, '--검사', '--서버만'], (글) => 말.push(글)), 0); assert.match(말.join('\n'), /컷표는 견주지 않았습니다/); assert.doesNotMatch(말.join('\n'), /컷표가 손님이 승인한 판과 같습니다/);
    // 컷표가 달라도 「서버만」은 서버의 지금 상태만 본다
    고쳐쓰기(편, (v) => { v.detail[0].손님글 = '다름'; }); assert.equal((await 돌림()).코드, 1); assert.equal((await 돌림('--서버만')).코드, 0);
    await o.직원({ action: 'draft_submit', oneLine: '또', note: '' }); assert.match(걸림들(await 돌림('--서버만')).join(), /대표 검수를 기다리는/);
    process.env.SYNK_PULSE_COMPANY_ORIGIN = 'http://127.0.0.1:9';
    const 끊김 = await 돌림('--서버만'); assert.equal(끊김.코드, 1); assert.match(걸림들(끊김).join(), /서버 확인 못 함/);
    const 봐줌 = await 돌림('--서버만', '--서버없으면주의'); assert.equal(봐줌.코드, 0); assert.deepEqual(봐줌.항목.map((x) => x.등급), ['주의']);
    쓰기(path.join(편, '컷표.json'), 견본(o)); for (const 더 of [['--서버만'], []]) { const 글 = []; assert.equal(await 도구.main(['대조', 편, '--검사', ...더, '--서버없으면주의'], (x) => 글.push(x)), 0); assert.match(글.at(-1), /승인과 결제는 확인하지 못했습니다/); assert.doesNotMatch(글.join('\n'), /그대로입니다/); }
    // 낼 판 파일을 못 읽으면 견준 것으로 치지 않고, 견줬으면 견줬다고 남긴다
    process.env.SYNK_PULSE_COMPANY_ORIGIN = f.base; assert.match(걸림들(await 돌림('--판', path.join(편, '없는판.json'))).join(), /견주지 못했습니다/);
    쓰기(path.join(편, '낼판.json'), { 판들: [] }); assert.equal((await 돌림('--판', path.join(편, '낼판.json'))).판확인, true); assert.equal((await 돌림()).판확인, false);
    쓰기(path.join(편, '손님승인.json'), '{깨짐'); assert.match(걸림들(await 돌림()).join(), /읽지 못했습니다/);
  } finally { for (const k of ['SYNK_PULSE_COMPANY_ORIGIN', 'SYNK_WORKSPACE_SESSION']) if (앞환경[k] === undefined) delete process.env[k]; else process.env[k] = 앞환경[k]; }
});
test('명령: 모르는 선택과 남는 인자는 거절한다', () => {
  assert.throws(() => 도구.인자읽기(['대조', '편', '--검사', '--서버만', '--판', 'x.json']), /--판과 함께 쓰지 않습니다/);
  assert.deepEqual(도구.인자읽기(['올리기', '편', '--그림', '--앱고침덮기', 'C1', '차례', '--잇기', 'a=C1']), { 명령: '올리기', 대상: '편', 덮기: ['C1', '차례'], 잇기: [{ 장면: 'a', 컷: 'C1' }], 판: '', 그림: true });
  for (const 나쁜 of [['대조', '편', '--판', 'x.json'], ['대조', '편', '--서버만'], ['대조', '편', '--서버없으면주의'], ['대조', '편', '--검사', '--잇기', 'a=C1'], ['대조', '편', '--json', '--잇기', 'a=C1'], ['올리기', '편', '--강제'], ['의견', '편', '--실행'], ['올리기', '편', '남음'], ['올리기', '편', '--앱고침덮기'], ['올리기', '편', '--잇기', 'C1'], ['지우기', '편'], ['올리기']]) assert.throws(() => 도구.인자읽기(나쁜));
});
