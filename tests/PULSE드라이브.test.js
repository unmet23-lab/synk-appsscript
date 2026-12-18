'use strict';

// PULSE 1차안 드라이브 가져오기(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md 6절).
// 임시 폴더를 드라이브 뿌리로 삼고, 임시 폴더에 띄운 회사 서버(합성 의뢰 하나)에 대고 돈다. 운영 작업실 · 실제 구글 드라이브는 건드리지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 드라이브 = require('../tools/PULSE드라이브.js');
const 의뢰 = require('../tools/PULSE의뢰.js');
const { Workspace } = require('../tools/작업실예약.js');
const 회사 = path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const 그림 = (꼬리) => Buffer.concat([png, Buffer.from(String(꼬리))]);
const wav = (tail = 0) => Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.alloc(24, tail)]);
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]);
const ANSWERS = { name: '합성 탄산수', kind: 'food', channels: ['shorts'], package: 's15', audience: '운동 끝나고 목마른 20대', oneThing: '한 캔에 맛이 다섯 번 바뀐다', action: 'buy', screenText: '다섯 가지 맛, 톡.', avoid: [], win: 'story', refs: [], models: [], modelChoice: 'ask', date: '', dateFree: true, approver: 'one', contactName: '김합성', company: '합성 음료', email: 'buyer@pulse-synthetic.test', phone: '', consent: true, rights: true, slots: {} };

test('뿌리 찾기: 환경 변수가 먼저, 「내 드라이브」 가운데 폴더가 있는 하나, 둘이면 쓰지 않는다. 폴더 명령은 세 칸과 넣는 법을 만든다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-drive-root-'));
  try {
    const a = path.join(방, 'A', '내 드라이브'), b = path.join(방, 'B', '내 드라이브');
    fs.mkdirSync(a, { recursive: true });fs.mkdirSync(b, { recursive: true });
    assert.deepEqual(드라이브.뿌리찾기({ env: {}, 후보: [a, b] }), { 없음: true });
    assert.throws(() => 드라이브.폴더('P-2026-AB12', { env: {}, 후보: [a, b] }), /SYNK_PULSE_DRIVE/, '내 드라이브가 둘이면 만들지 않는다');
    const r = 드라이브.폴더('P-2026-AB12', { env: {}, 후보: [a] });
    for (const 칸 of ['룩보드', '가편집', '자료']) assert.ok(fs.statSync(path.join(r.방, 칸)).isDirectory());
    const 안내 = fs.readFileSync(path.join(r.방, '넣는 법.txt'), 'utf8');
    assert.match(안내, /공유 링크는 손님에게 보내지 말아/);assert.doesNotMatch(안내, /[·—]/, '안내에는 기록용 가운뎃점과 줄표를 쓰지 않는다');
    assert.equal(드라이브.뿌리찾기({ env: {}, 후보: [a, b] }).뿌리, path.join(a, 드라이브.뿌리이름));
    fs.mkdirSync(path.join(b, 드라이브.뿌리이름));
    assert.ok(드라이브.뿌리찾기({ env: {}, 후보: [a, b] }).여럿, '두 드라이브에 다 있으면 고르지 않는다');
    assert.equal(드라이브.뿌리찾기({ env: { SYNK_PULSE_DRIVE: b }, 후보: [a] }).뿌리, path.resolve(b));
    assert.throws(() => 드라이브.폴더('P-26-1', { env: {}, 후보: [a] }), /번호 꼴/);
    // 같은 번호로 시작하는 폴더가 있으면 새로 만들지 않고 그 폴더를 쓴다. 둘 이상이면 멈춘다(카본 C1)
    const 뿌리a = path.join(a, 드라이브.뿌리이름);fs.mkdirSync(path.join(뿌리a, 'P-2026-CD34 합성 탄산수'), { recursive: true });
    assert.equal(path.basename(드라이브.폴더('P-2026-CD34', { env: {}, 후보: [a] }).방), 'P-2026-CD34 합성 탄산수');
    assert.ok(!fs.existsSync(path.join(뿌리a, 'P-2026-CD34')));
    fs.mkdirSync(path.join(뿌리a, 'P-2026-CD34 (1)'));
    assert.throws(() => 드라이브.폴더('P-2026-CD34', { env: {}, 후보: [a] }), /둘 이상/);
    assert.deepEqual(['질감_벽.png', '색감 2.jpg', '색.png', '조명.png', '빛 새벽.png', '하늘.png'].map(드라이브.갈래), ['texture', 'color', 'color', 'light', 'light', 'mood']);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('가져오기: 보이기만은 올리지 않고, 실행은 룩 보드 · 가편집 · 자료를 올려 꾸러미에 더한다. 같은 내용은 다시 올리지 않고, 뺀 그림은 돌아오지 않는다', async (t) => {
  const { createCompanyApp } = await import(path.join(회사, 'server.mjs').replace(/\\/g, '/').replace(/^([A-Za-z]):/, 'file:///$1:'));
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-drive-tool-'));
  const app = createCompanyApp({ dataDir: path.join(방, 'server'), clientIntakeDir: path.join(방, 'inbox'), host: '127.0.0.1', port: 0, origin: 'http://127.0.0.1:0', allowTestHost: true, schedule: false, workNotificationsEnabled: false, webPushEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: null, pulseRequestFreeBytes: async () => 100 * 1024 ** 3 });
  const address = await app.start(), base = 'http://127.0.0.1:' + address.port;
  t.after(async () => { await app.stop(); fs.rmSync(방, { recursive: true, force: true }); });
  const admin = app.store.createUser({ name: '관리자', email: 'founder@pulse-synthetic.test', role: 'admin' });
  const token = app.store.mint('session', admin.id, { csrfToken: 'staff-csrf' }, 120);
  const jar = [];
  const call = async (p, body, csrf = '') => { const r = await fetch(base + p, { method: 'POST', headers: { Origin: app.origin, 'Content-Type': 'application/json', ...(jar.length ? { Cookie: jar.join('; ') } : {}), ...(csrf ? { 'X-Pulse-CSRF': csrf } : {}) }, body: JSON.stringify(body) }); for (const line of r.headers.getSetCookie?.() || []) jar.push(line.split(';')[0]); return r.json(); };
  const draft = (await call('/pulse/api/request/start', {})).draft;
  const sent = await call('/pulse/api/request/submit', { answers: ANSWERS }, draft.csrf);
  const 보낸 = [], 판409글 = '그사이 다른 창이나 고객이 내용을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.';let 가짜409 = 0, 사이에 = null, 가짜409글 = 판409글, 가짜시작 = false, 가짜상태 = 409;
  const ws = new Workspace(app.origin, { base, fetchImpl: async (url, init = {}) => { 보낸.push({ url: String(url), method: init.method || 'GET', body: typeof init.body === 'string' ? init.body : '' }); if (가짜409 > 0 && init.method === 'POST' && /studio\/media$/.test(String(url))) { 가짜409--; if (사이에) { const 할일 = 사이에; 사이에 = null; await 할일(); } return new Response(JSON.stringify({ error: 가짜409글 }), { status: 가짜상태, headers: { 'content-type': 'application/json' } }); } if (가짜시작 && !init.method && /\/studio$/.test(String(url))) { const r = await fetch(url, init), j = await r.json();j.project.studio.request.rounds = [...(j.project.studio.request.rounds || []), { kind: 'images', approvedAt: '2026-12-19T00:00:00.000Z' }];return new Response(JSON.stringify(j), { status: r.status, headers: { 'content-type': 'application/json' } }); } return fetch(url, init); } });
  await ws.useSession(token);
  const 줄들 = await 의뢰.목록(ws);
  // 드라이브(임시 폴더): 룩보드 셋(하나는 설명) · 가편집 둘(늦은 것이 소리) · 자료 영상 하나 · 받지 않는 형식 · 바로가기 · 숨김
  const 뿌리 = path.join(방, 'drive'), 칸 = (이름) => path.join(뿌리, `${sent.number} 합성 탄산수`, 이름);
  for (const 이름 of ['룩보드', '가편집', '자료']) fs.mkdirSync(칸(이름), { recursive: true });
  fs.writeFileSync(path.join(칸('룩보드'), '질감_유리.png'), 그림('a'));fs.writeFileSync(path.join(칸('룩보드'), '질감_유리.txt'), '﻿거친 유리 질감\r\n둘째 줄은 쓰지 않는다');
  fs.writeFileSync(path.join(칸('룩보드'), '조명.png'), 그림('b'));fs.writeFileSync(path.join(칸('룩보드'), '하늘.png'), 그림('c'));
  fs.writeFileSync(path.join(칸('룩보드'), '메모.gdoc'), '{}');fs.writeFileSync(path.join(칸('룩보드'), '.숨김.png'), 그림('h'));fs.writeFileSync(path.join(칸('룩보드'), '설명서.pdf'), 'pdf');
  fs.writeFileSync(path.join(칸('가편집'), '옛소리.wav'), wav(1));
  const 지금 = Date.now() + 5 * 60 * 1000; // 1분 미루기를 지나 보이게 시계를 앞으로
  const 새소리 = path.join(칸('가편집'), '가편집_v2.wav');fs.writeFileSync(새소리, wav(2));fs.utimesSync(새소리, new Date(지금 - 120000), new Date(지금 - 120000));
  fs.writeFileSync(path.join(칸('자료'), '컷1.mp4'), mp4);
  const 꾸러미 = () => app.store.get('clientProjects', sent.projectId).studio.draftKit;
  const 자료수 = () => app.store.get('clientProjects', sent.projectId).studio.assets.length;
  const 장부방 = path.join(방, 'ledger'), 옵션 = { 뿌리, 방: 장부방, 지금 };

  // 보이기만: POST 없음
  const 보기 = await 드라이브.가져오기(ws, 줄들, 옵션);
  assert.equal(보낸.filter((x) => x.method === 'POST').length, 0, '보이기만은 아무것도 올리지 않는다');
  assert.equal(보기.할일.length, 5, '룩보드 셋, 가장 늦은 가편집 하나, 자료 하나');
  assert.ok(보기.건너뜀.some((s) => /설명서\.pdf: 받지 않는 형식/.test(s)));

  // 실행
  const r = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(r.가져옴, 5);assert.equal(r.더함, 3);assert.equal(r.소리, true);assert.deepEqual(r.실패, []);
  const kit = 꾸러미(), 이름 = (id) => app.store.get('clientProjects', sent.projectId).studio.assets.find((a) => a.id === id)?.fileName;
  assert.deepEqual(kit.look.map((x) => [이름(x.assetId), x.aspect, x.note]), [['조명.png', 'light', ''], ['질감_유리.png', 'texture', '거친 유리 질감'], ['하늘.png', 'mood', '']], '이름 순서, 앞머리 갈래, 같은 이름 .txt의 첫 줄');
  assert.equal(이름(kit.sound.assetId), '가편집_v2.wav', '가장 늦게 바뀐 소리 하나');
  assert.ok(app.store.get('clientProjects', sent.projectId).studio.assets.some((a) => a.fileName === '컷1.mp4'), '자료는 올리기만');
  assert.ok(!보낸.some((x) => /drive\.google|googleusercontent/.test(x.url)), '드라이브 공개 링크를 쓰지 않는다');

  // 다시: 같은 내용은 올리지 않고 꾸러미도 그대로
  const 전자료 = 자료수(), 전판 = 꾸러미().revision;
  const 원래읽기 = fs.readFileSync;let 읽음 = 0;
  fs.readFileSync = function (p, ...rest) { if (String(p).startsWith(뿌리)) 읽음++; return 원래읽기.call(this, p, ...rest); };
  let 다시;try { 다시 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true }); } finally { fs.readFileSync = 원래읽기; }
  assert.equal(다시.가져옴, 0);assert.equal(자료수(), 전자료);assert.equal(꾸러미().revision, 전판);
  assert.equal(읽음, 0, '크기와 수정 시각이 그대로인 파일은 지문 기억으로 견주고 다시 읽지 않는다(드라이브 스트리밍 모드의 내려받기)');
  assert.ok(Object.keys(JSON.parse(fs.readFileSync(path.join(장부방, '지문.json'), 'utf8'))).length >= 5);

  // 직원이 앱에서 한 장을 빼면 다음 회차에 돌아오지 않는다
  const 프로젝트 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project, 남길 = 프로젝트.studio.draftKit.look.filter((x) => 이름(x.assetId) !== '하늘.png');
  await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 프로젝트.revision, action: 'draft_kit_save', look: 남길.map(({ trMissing: _t, ...x }) => x), sound: 프로젝트.studio.draftKit.sound });
  await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.deepEqual(꾸러미().look.map((x) => 이름(x.assetId)), ['조명.png', '질감_유리.png']);
  {const 지금본 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project;
   await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 지금본.revision, action: 'draft_kit_save', look: 지금본.studio.draftKit.look.map(({ trMissing: _t, ...x }) => x), sound: null });}
  await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(꾸러미().sound, null, '직원이 뺀 가편집 소리는 다음 회차에 돌아오지 않는다');

  // 같은 이름의 그림을 새 내용으로 바꾸면 그 장의 그림만 갈아 끼운다(갈래 · 설명 유지)
  {const 지금본 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project, look = 지금본.studio.draftKit.look.map(({ trMissing: _t, ...x }) => x);look[1].note = '작업실에서 고친 설명';
   await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 지금본.revision, action: 'draft_kit_save', look, sound: null });}
  const 옛id = 꾸러미().look[1].assetId;
  fs.writeFileSync(path.join(칸('룩보드'), '질감_유리.png'), 그림('a2'));
  const 갈이 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(갈이.가져옴, 1);
  const 장 = 꾸러미().look[1];assert.notEqual(장.assetId, 옛id);assert.equal(이름(장.assetId), '질감_유리.png');assert.equal(장.aspect, 'texture');assert.equal(장.note, '작업실에서 고친 설명', '같은 이름 .txt가 있어도 갈아 끼울 때는 작업실 설명을 지킨다');

  // 서버가 거절한 파일(속이 PNG가 아님)은 장부에 남고, 바뀌기 전에는 다시 올리지 않는다
  fs.writeFileSync(path.join(칸('룩보드'), '깨진.png'), Buffer.from('not a png at all'));
  const 거절 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(거절.실패.length, 1);assert.match(거절.실패[0], /깨진\.png/);
  const 올림수 = () => 보낸.filter((x) => x.method === 'POST' && /studio\/media$/.test(x.url)).length, 전올림 = 올림수();
  const 또 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(또.실패.length, 0);assert.equal(올림수(), 전올림, '같은 파일은 다시 올리지 않는다');
  assert.equal(또.묵힘.length, 1);assert.match(또.묵힘[0], /깨진\.png: .+/, '거절된 채 남은 파일은 까닭과 함께 회차마다 보인다');
  assert.ok(JSON.parse(fs.readFileSync(path.join(장부방, '실패.json'), 'utf8'))[`${path.basename(path.dirname(칸('룩보드')))}/룩보드/깨진.png`].까닭);
  // 판 번호 409(올리는 사이 직원이 저장함)가 두 번 나면 장부에 넣지 않고 다음 회차로 미룬다(CC2)
  fs.writeFileSync(path.join(칸('자료'), '판번호.png'), 그림('rev'));가짜409 = 2;
  const 충돌 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(충돌.실패.length, 0);assert.ok(충돌.미룸 >= 1);assert.equal(가짜409, 0);
  const 다음 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(다음.가져옴, 1, '다음 회차에 다시 올린다');

  // 1분 안에 바뀐 파일은 미룬다. 잠금이 잡혀 있으면 회차를 건너뛴다.
  fs.writeFileSync(path.join(칸('자료'), '방금.png'), 그림('now'));
  const 미룸 = await 드라이브.가져오기(ws, 줄들, { 뿌리, 방: 장부방, 실행: true, 지금: Date.now() });
  assert.ok(미룸.미룸 >= 1);assert.ok(!app.store.get('clientProjects', sent.projectId).studio.assets.some((a) => a.fileName === '방금.png'));
  fs.writeFileSync(path.join(장부방, '잠금'), '1');
  const 잠김 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(잠김.알림, '다른 회차가 가져오는 중');
  fs.rmSync(path.join(장부방, '잠금'));

  // 회차 상한: 파일 하나만 허락하면 하나만 올리고 나머지는 미룬다
  fs.writeFileSync(path.join(칸('자료'), '추가1.png'), 그림('x1'));fs.writeFileSync(path.join(칸('자료'), '추가2.png'), 그림('x2'));
  const 상한 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true, 한도: { 파일: 1, 바이트: 1e9, 시간: 60000 } });
  assert.equal(상한.가져옴, 1);assert.ok(상한.미룸 >= 1);

  // 룩 보드 빈자리만큼만 더한다: 두 장이 있는 꾸러미에 일곱 장을 넣으면 여섯 장만 들어가 여덟 장이 된다(CC6)
  for (let i = 0; i < 7; i++) fs.writeFileSync(path.join(칸('룩보드'), `분위기${i}.png`), 그림(`m${i}`));
  const 빈자리 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(꾸러미().look.length, 8);assert.equal(빈자리.더함, 6);assert.deepEqual(빈자리.실패, []);
  // 가편집 칸에 받는 중인 새 소리가 있으면 그 회차는 옛 소리로 덮지 않는다(카본 C2)
  {const 지금본 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project;
   await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 지금본.revision, action: 'draft_kit_save', look: 지금본.studio.draftKit.look.map(({ trMissing: _t, ...x }) => x), sound: null });}
  const 셋째 = path.join(칸('가편집'), '가편집_v3.wav');fs.writeFileSync(셋째, wav(3));fs.utimesSync(셋째, new Date(지금 - 120000), new Date(지금 - 120000));
  const 받는중 = path.join(칸('가편집'), '가편집_v4.wav');fs.writeFileSync(받는중, wav(4));fs.utimesSync(받는중, new Date(지금 - 10000), new Date(지금 - 10000));
  const 덮기 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(덮기.소리, false);assert.equal(꾸러미().sound, null, '받는 중인 소리가 있으면 남은 소리로 바꾸지 않는다');
  fs.rmSync(받는중);
  // 같은 번호 폴더가 둘이면(복사본) 어느 쪽도 올리지 않고 알린다(카본 C1)
  const 복사 = path.join(뿌리, `${sent.number} 합성 탄산수 - 복사본`, '룩보드');fs.mkdirSync(복사, { recursive: true });fs.writeFileSync(path.join(복사, '다른의뢰.png'), 그림('other'));
  const 전올림2 = 올림수(), 겹침 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(올림수(), 전올림2);assert.equal(겹침.건너뜀.filter((s) => s.includes('같은 번호 폴더가 둘 이상')).length, 1);
  fs.rmSync(path.dirname(복사), { recursive: true, force: true });
  // 사진 상품은 가편집 소리를 올리지 않고 알린다(카본 C4)
  {const raw = app.store.get('clientProjects', sent.projectId);raw.studio.request.answers.package = 'photo';app.store.put('clientProjects', sent.projectId, raw);}
  const 사진 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.ok(사진.건너뜀.some((s) => /가편집: 사진 상품이라/.test(s)));assert.ok(!app.store.get('clientProjects', sent.projectId).studio.assets.some((a) => a.fileName === '가편집_v3.wav'), '사진 상품은 소리를 올리지 않는다');
  // 작업실에 없는 번호 폴더는 건너뛴다
  fs.mkdirSync(path.join(뿌리, 'P-2026-FFFF', '룩보드'), { recursive: true });
  const 없음 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.ok(없음.건너뜀.includes('P-2026-FFFF: 작업실에 없는 의뢰'));
  // ── 아스트라 검수 고침 ──
  {const raw = app.store.get('clientProjects', sent.projectId);raw.studio.request.answers.package = 's15';app.store.put('clientProjects', sent.projectId, raw);}
  fs.rmSync(path.join(뿌리, 'P-2026-FFFF'), { recursive: true, force: true });
  const 자료이름 = (name) => app.store.get('clientProjects', sent.projectId).studio.assets.filter((a) => a.fileName === name);
  // GC10: 보이기만도 실패 장부를 읽어 거절된 그대로인 파일을 올릴 파일로 세지 않고, 같은 내용 두 파일은 하나로 센다
  fs.writeFileSync(path.join(칸('자료'), '쌍1.png'), 그림('twin'));fs.writeFileSync(path.join(칸('자료'), '쌍2.png'), 그림('twin'));
  const 미리보기 = await 드라이브.가져오기(ws, 줄들, 옵션);
  assert.ok(!미리보기.할일.some((s) => s.includes('깨진.png')), '거절된 그대로인 파일은 올릴 파일이 아니다');
  assert.ok(미리보기.묵힘.some((s) => s.includes('깨진.png')));
  assert.equal(미리보기.할일.filter((s) => /쌍[12]\.png/.test(s)).length, 1, '같은 내용은 한 번만 센다');
  fs.rmSync(path.join(칸('자료'), '쌍1.png'));fs.rmSync(path.join(칸('자료'), '쌍2.png'));
  // GC8: 0바이트 설명 파일은 동기화 중일 수 있어 그림까지 미룬다
  fs.writeFileSync(path.join(칸('자료'), '빈설명.png'), 그림('empty-note'));fs.writeFileSync(path.join(칸('자료'), '빈설명.txt'), '');
  const 빈 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.ok(빈.미룸 >= 1);assert.equal(자료이름('빈설명.png').length, 0);
  fs.rmSync(path.join(칸('자료'), '빈설명.png'));fs.rmSync(path.join(칸('자료'), '빈설명.txt'));
  // GC3: 칸 폴더가 링크(정션)면 따라가 읽지 않는다
  const 남의폴더 = path.join(방, '남의 의뢰 자료');fs.mkdirSync(남의폴더, { recursive: true });fs.writeFileSync(path.join(남의폴더, '남의그림.png'), 그림('foreign'));
  fs.renameSync(칸('자료'), 칸('자료_진짜'));fs.symlinkSync(남의폴더, 칸('자료'), 'junction');
  let 링크;try { 링크 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true }); } finally { try { fs.rmdirSync(칸('자료')); } catch { fs.unlinkSync(칸('자료')); } fs.renameSync(칸('자료_진짜'), 칸('자료')); }
  assert.ok(fs.existsSync(path.join(남의폴더, '남의그림.png')), '링크를 치울 때 남의 폴더는 그대로다');
  assert.ok(링크.건너뜀.some((s) => /링크 폴더라 읽지 않음/.test(s)));assert.equal(자료이름('남의그림.png').length, 0);
  // GC2: 읽는 사이 동기화로 크기가 바뀐 파일은 반쪽을 올리지 않고 미룬다. 다음 회차에 다 받은 파일을 올린다
  const 변하는 = path.join(칸('자료'), '변하는.png');fs.writeFileSync(변하는, 그림('half'));
  const 읽기원래 = fs.readFileSync;
  fs.readFileSync = function (p, ...rest) { const 읽은 = 읽기원래.call(this, p, ...rest); if (String(p) === 변하는) { fs.readFileSync = 읽기원래;fs.appendFileSync(변하는, 'rest'); } return 읽은; };
  let 반쪽;try { 반쪽 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true }); } finally { fs.readFileSync = 읽기원래; }
  assert.ok(반쪽.미룸 >= 1);assert.equal(자료이름('변하는.png').length, 0, '읽는 사이 바뀐 파일은 올리지 않는다');
  const 온전 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(온전.가져옴, 1);assert.equal(자료이름('변하는.png')[0].byteSize, fs.statSync(변하는).size);
  // GC4: 409 사이에 직원이 같은 내용을 올렸으면 다시 보내지 않고 그 자료를 쓴다
  fs.writeFileSync(path.join(칸('자료'), '사이.png'), 그림('between'));
  사이에 = async () => {
    const p = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project, body = 그림('between');
    const r = await ws.fetch(ws.base + `/api/client-projects/${sent.projectId}/studio/media`, { method: 'POST', redirect: 'error', body, headers: ws.headers({ 'content-type': 'image/png', 'content-length': String(body.length), 'x-file-name': encodeURIComponent('직원이올림.png'), 'x-project-revision': String(p.revision) }) });
    assert.ok(r.ok, String(r.status));await r.arrayBuffer();
  };
  가짜409 = 1;
  const 전올림3 = 올림수(), 사이 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(가짜409, 0);assert.equal(사이에, null);
  assert.equal(올림수(), 전올림3 + 2, '도구가 한 번(409), 직원이 한 번 — 같은 내용을 다시 보내지 않는다');
  assert.equal(자료이름('사이.png').length, 0);assert.equal(자료이름('직원이올림.png').length, 1);assert.deepEqual(사이.실패, []);
  // GC9: 회차 한도는 서버가 거절한 파일도 센다(깨진 파일 셋에 파일 둘이면 둘만 보낸다)
  for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(칸('자료'), `깨짐${i}.png`), Buffer.from(`broken ${i}`));
  const 깨짐 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true, 한도: { 파일: 2, 바이트: 1e9, 시간: 60000 } });
  assert.equal(깨짐.실패.length, 2);assert.ok(깨짐.미룸 >= 1);
  for (let i = 0; i < 3; i++) fs.rmSync(path.join(칸('자료'), `깨짐${i}.png`));
  // GC5: 가편집 소리는 파일 자체가 바뀐 때로 고른다 — 옛 소리의 설명만 고쳐도 옛 소리가 뽑히지 않는다
  for (const 이름 of fs.readdirSync(칸('가편집'))) fs.rmSync(path.join(칸('가편집'), 이름));
  const v5 = path.join(칸('가편집'), '가편집_v5.wav'), v6 = path.join(칸('가편집'), '가편집_v6.wav'), v5글 = path.join(칸('가편집'), '가편집_v5.txt');
  fs.writeFileSync(v5, wav(5));fs.utimesSync(v5, new Date(지금 - 100000), new Date(지금 - 100000));
  fs.writeFileSync(v6, wav(6));fs.utimesSync(v6, new Date(지금 - 90000), new Date(지금 - 90000));
  fs.writeFileSync(v5글, '설명만 고친 옛 소리');fs.utimesSync(v5글, new Date(지금 - 80000), new Date(지금 - 80000));
  await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(이름(꾸러미().sound?.assetId), '가편집_v6.wav', '설명 파일이 늦게 바뀌어도 소리는 가장 늦은 소리 파일');
  // GC6: 이름이 다른 자료로 먼저 올라간 내용이 룩 보드에 든 뒤 그 자리 파일을 바꾸면, 새 장을 더하지 않고 그 장을 갈아 끼운다
  {const 지금본 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project;
   await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 지금본.revision, action: 'draft_kit_save', look: 지금본.studio.draftKit.look.slice(0, 6).map(({ trMissing: _t, ...x }) => x), sound: 지금본.studio.draftKit.sound });}
  // 두 자리를 비우면 앞서 못 들어간 분위기6.png가 한 자리를 먼저 채운다
  fs.writeFileSync(path.join(칸('자료'), '원본.png'), 그림('same6'));
  await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  fs.writeFileSync(path.join(칸('룩보드'), '질감_결.png'), 그림('same6'));
  await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  const 결장 = 꾸러미().look.find((x) => 이름(x.assetId) === '원본.png');
  assert.ok(결장, '같은 내용이면 먼저 올라간 자료를 룩 보드에 쓴다');assert.equal(결장.aspect, 'texture');assert.equal(꾸러미().look.length, 8);
  fs.writeFileSync(path.join(칸('룩보드'), '질감_결.png'), 그림('new6'));
  const 바꿈 = await 드라이브.가져오기(ws, 줄들, { ...옵션, 실행: true });
  assert.equal(바꿈.가져옴, 1);assert.equal(꾸러미().look.length, 8, '새 장을 더하지 않는다');
  const 바뀐장 = 꾸러미().look.find((x) => x.id === 결장.id);
  assert.equal(이름(바뀐장.assetId), '질감_결.png', '그 장의 그림만 갈아 끼운다');assert.equal(바뀐장.aspect, 'texture');
  // ── 다시 검수 고침 ── 시계를 새로 잡는다(바뀐 때는 ctime도 보므로 시험이 길어져도 미룸 판정이 흔들리지 않게)
  const 지금2 = Date.now() + 5 * 60 * 1000, 옵2 = { ...옵션, 지금: 지금2, 실행: true };
  const 지문들 = () => JSON.parse(fs.readFileSync(path.join(장부방, '지문.json'), 'utf8'));
  const 결열쇠 = `${path.basename(path.dirname(칸('룩보드')))}/룩보드/질감_결.png`;
  const 자료지문 = (id) => app.store.get('clientProjects', sent.projectId).studio.assets.find((a) => a.id === id)?.sha256;
  const sha = (b) => require('node:crypto').createHash('sha256').update(b).digest('hex');
  // GA4: 그 자리 파일을 잠깐 다른 장과 같은 내용으로 바꿨다가 다시 고치면, 그 파일이 넣은 장만 갈아 끼우고 다른 장은 그대로다
  const 다른이름 = ['조명.png', '하늘.png', '질감_유리.png'].find((n) => 꾸러미().look.some((x) => 이름(x.assetId) === n));
  assert.ok(다른이름, '룩 보드에 다른 장이 있다');
  const 다른장 = 꾸러미().look.find((x) => 이름(x.assetId) === 다른이름);
  fs.writeFileSync(path.join(칸('룩보드'), '질감_결.png'), fs.readFileSync(path.join(칸('룩보드'), 다른이름)));
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(자료지문(꾸러미().look.find((x) => x.id === 결장.id).assetId), sha(그림('new6')), '이미 다른 장에 든 내용이면 갈아 끼우지 않는다');
  assert.equal(지문들()[결열쇠].장, sha(그림('new6')), '읽기만 한 지문은 넣은 내용이 아니다');
  fs.writeFileSync(path.join(칸('룩보드'), '질감_결.png'), 그림('z6'));
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(자료지문(꾸러미().look.find((x) => x.id === 결장.id).assetId), sha(그림('z6')), '그 자리 파일이 넣은 장을 갈아 끼운다');
  assert.equal(꾸러미().look.find((x) => x.id === 다른장.id).assetId, 다른장.assetId, '다른 장은 그대로다');
  // GA10 · CA3: 고친 직후라 미룬 회차에도 그 자리 파일의 기억이 남아, 다음 회차에 같은 장을 갈아 끼운다
  const 결 = path.join(칸('룩보드'), '질감_결.png');
  fs.writeFileSync(결, 그림('w6'));fs.utimesSync(결, new Date(지금2 - 10000), new Date(지금2 - 10000));
  const 미룬 = await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.ok(미룬.미룸 >= 1);assert.equal(지문들()[결열쇠].장, sha(그림('z6')), '미룬 파일의 기억은 지우지 않는다');
  fs.utimesSync(결, new Date(지금2 - 120000), new Date(지금2 - 120000));
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(자료지문(꾸러미().look.find((x) => x.id === 결장.id).assetId), sha(그림('w6')));assert.equal(꾸러미().look.length, 8);
  // GA3: 수정 시각을 그대로 둔 채 같은 길이의 다른 내용으로 덮어도 다시 읽어 올린다
  const 같은길이 = path.join(칸('자료'), '같은길이.png'), 옛때 = new Date(지금2 - 300000);
  fs.writeFileSync(같은길이, 그림('len1'));fs.utimesSync(같은길이, 옛때, 옛때);
  await 드라이브.가져오기(ws, 줄들, 옵2);
  fs.writeFileSync(같은길이, 그림('len2'));fs.utimesSync(같은길이, 옛때, 옛때);
  const 덮음 = await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(덮음.가져옴, 1);assert.deepEqual(자료이름('같은길이.png').map((a) => a.sha256).sort(), [sha(그림('len1')), sha(그림('len2'))].sort());
  // CA1: 검사에 걸린 409(판 번호와 무관)는 장부에 남기고 다시 보내지 않는다. 판 번호 409만 다음 회차로 미룬다
  fs.writeFileSync(path.join(칸('자료'), '검사409.png'), 그림('check409'));
  가짜409글 = '이 프로젝트의 기록이 가득 찼어요. 새 프로젝트로 이어 가 주세요.';가짜409 = 1;
  const 검사 = await 드라이브.가져오기(ws, 줄들, 옵2);
  가짜409글 = 판409글;
  assert.equal(가짜409, 0);assert.ok(검사.실패.some((s) => s.includes('검사409.png')));
  const 전올림4 = 올림수(), 검사다음 = await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(올림수(), 전올림4, '거절된 그대로인 파일은 다시 보내지 않는다');assert.ok(검사다음.묵힘.some((s) => s.includes('검사409.png')));
  fs.rmSync(path.join(칸('자료'), '검사409.png'));
  // GA5: 409로 다시 읽은 사이 손님이 장면 이미지 판을 승인해 제작이 시작됐으면 다시 보내지 않고 멈춘다
  fs.writeFileSync(path.join(칸('자료'), '시작사이.png'), 그림('started'));
  사이에 = async () => { 가짜시작 = true; };가짜409 = 1;
  const 전올림5 = 올림수(), 시작 = await 드라이브.가져오기(ws, 줄들, 옵2);
  가짜시작 = false;
  assert.equal(올림수(), 전올림5 + 1, '409를 받은 한 번뿐이다');assert.equal(자료이름('시작사이.png').length, 0);
  assert.ok(시작.건너뜀.some((s) => s.endsWith('제작을 시작한 의뢰')));
  fs.rmSync(path.join(칸('자료'), '시작사이.png'));
  // GA8 · GA11 · CA4: 직원이 앱에서 고친 소리 설명과 번역은, 같은 이름의 소리를 다시 내보내도, 설명 파일을 고쳐도 지킨다. 서버가 설명이 있는 소리의 글을 지킨다(Fable 설계 검토 1218c)
  for (const 이름 of fs.readdirSync(칸('가편집'))) fs.rmSync(path.join(칸('가편집'), 이름));
  const 소리 = path.join(칸('가편집'), '가편집.wav'), 소리글 = path.join(칸('가편집'), '가편집.txt'), 때맞춤 = (ms) => { for (const f of [소리, 소리글]) if (fs.existsSync(f)) fs.utimesSync(f, new Date(지금2 - ms), new Date(지금2 - ms)); };
  fs.writeFileSync(소리, wav(11));fs.writeFileSync(소리글, '첫 소리');때맞춤(200000);
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(꾸러미().sound.note, '첫 소리');
  {const 지금본 = (await ws.get(`/api/client-projects/${sent.projectId}/studio`)).project;
   await ws.post(`/api/client-projects/${sent.projectId}/studio`, { revision: 지금본.revision, action: 'draft_kit_save', look: 지금본.studio.draftKit.look.map(({ trMissing: _t, ...x }) => x), sound: { assetId: 지금본.studio.draftKit.sound.assetId, note: '목소리와 음악' } });}
  fs.writeFileSync(소리, wav(12));때맞춤(150000);
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(이름(꾸러미().sound.assetId), '가편집.wav');assert.equal(자료지문(꾸러미().sound.assetId), sha(wav(12)));
  assert.equal(꾸러미().sound.note, '목소리와 음악', '설명 파일이 그대로면 직원 설명을 지킨다');
  fs.writeFileSync(소리, wav(13));fs.writeFileSync(소리글, '새로 고친 설명');때맞춤(100000);
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(자료지문(꾸러미().sound.assetId), sha(wav(13)));assert.equal(꾸러미().sound.note, '목소리와 음악', '설명이 있는 소리는 설명 파일을 고쳐도 직원 설명을 지킨다(PC 기억에 기대지 않는다)');
  // CA2: 오래된 빈 설명 파일은 빈 설명으로 읽고, 오래된 빈 소리 파일은 까닭과 함께 건너뛰어 가편집 소리를 막지 않는다
  fs.writeFileSync(path.join(칸('자료'), '오래빈설명.png'), 그림('old-empty-note'));fs.writeFileSync(path.join(칸('자료'), '오래빈설명.txt'), '');
  fs.writeFileSync(path.join(칸('가편집'), '빈소리.wav'), '');fs.writeFileSync(소리, wav(14));때맞춤(90000);
  const 오래빈 = await 드라이브.가져오기(ws, 줄들, { ...옵2, 지금: Date.now() + 11 * 60 * 1000 }); // 빈 파일들이 10분 넘게 그대로인 회차
  assert.equal(자료이름('오래빈설명.png').length, 1, '오래된 빈 설명 파일은 그림을 막지 않는다');
  assert.ok(오래빈.건너뜀.some((s) => /빈소리\.wav: 빈 파일/.test(s)));assert.equal(자료지문(꾸러미().sound.assetId), sha(wav(14)), '빈 소리 파일이 가편집 소리를 막지 않는다');
  // GA1 · CA1: 들르지 않은 의뢰의 지문 기억(넣은 내용, 앞 판이 남긴 소리 설명 줄)은 지우지 않는다 — 건너뛴 폴더, 번호를 준 실행, 서버 문제로 멈춘 회차. 뿌리에서 사라진 폴더의 기억만 지운다
  const 남폴더 = 'P-0000-0A0B 남의 의뢰', 남열쇠 = `${남폴더}/룩보드/질감.png`, 남글열쇠 = `#소리글/${남폴더}`;
  fs.mkdirSync(path.join(뿌리, 남폴더, '룩보드'), { recursive: true });
  fs.writeFileSync(path.join(장부방, '지문.json'), JSON.stringify({ ...지문들(), [남열쇠]: { 표: '1:2:3', sha: 'a'.repeat(64), 장: 'b'.repeat(64) }, [남글열쇠]: { 글: 'c'.repeat(64) } }));
  const 남기억 = () => [지문들()[남열쇠]?.장, 지문들()[남글열쇠]?.글];
  const 건너뜀회차 = await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.ok(건너뜀회차.건너뜀.some((s) => s.startsWith('P-0000-0A0B: 작업실에 없는 의뢰')));
  assert.deepEqual(남기억(), ['b'.repeat(64), 'c'.repeat(64)], '건너뛴 의뢰의 기억은 그대로');
  await 드라이브.가져오기(ws, 줄들, { ...옵2, 번호: sent.number });
  assert.deepEqual(남기억(), ['b'.repeat(64), 'c'.repeat(64)], '번호를 준 실행은 다른 의뢰의 기억을 지우지 않는다');
  // 룩 보드 맨 앞 차례의 새 그림을 올리다 서버가 500으로 멈추면, 그 뒤 차례 파일(질감_결.png)의 기억과 다른 의뢰의 기억이 그대로다
  const 앞그림 = path.join(칸('룩보드'), '가_새.png');fs.writeFileSync(앞그림, 그림('first500'));fs.utimesSync(앞그림, new Date(지금2 - 120000), new Date(지금2 - 120000));
  const 결기억 = 지문들()[결열쇠];assert.ok(결기억?.장);
  가짜상태 = 500;가짜409 = 1;
  await assert.rejects(드라이브.가져오기(ws, 줄들, 옵2), (e) => e.status === 500);
  가짜상태 = 409;가짜409 = 0;
  assert.deepEqual(지문들()[결열쇠], 결기억, '멈춘 회차가 뒤 차례 파일의 기억을 지우지 않는다');
  assert.deepEqual(남기억(), ['b'.repeat(64), 'c'.repeat(64)]);
  fs.rmSync(앞그림);
  // 뿌리에서 사라진 폴더의 기억은 지운다
  fs.rmSync(path.join(뿌리, 남폴더), { recursive: true, force: true });
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.deepEqual(남기억(), [undefined, undefined], '사라진 폴더의 기억은 지운다');
  assert.deepEqual(지문들()[결열쇠], 결기억, '훑은 폴더에 남은 파일의 기억은 그대로');
  // GA1(1218d): 여덟 장이 찬 채 같은 내용의 파일 둘이 들어오면, 자리가 없어 지나간 앞 파일이 뒤 파일의 갈아 끼우기를 막지 않는다
  const 같은앞 = path.join(칸('룩보드'), '가_같음.png');
  for (const f of [같은앞, 결]) { fs.writeFileSync(f, 그림('dup7'));fs.utimesSync(f, new Date(지금2 - 120000), new Date(지금2 - 120000)); }
  await 드라이브.가져오기(ws, 줄들, 옵2);
  assert.equal(꾸러미().look.length, 8);assert.equal(자료지문(꾸러미().look.find((x) => x.id === 결장.id).assetId), sha(그림('dup7')), '뒤 파일이 제 장을 갈아 끼운다');
  fs.rmSync(같은앞);
});
