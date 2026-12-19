'use strict';
// 받은 손글씨 이름 후보를 언어별 장부에 나눠 합치는 자리를 본다. 언어 검증과 상한, 거절한 키, 원격 장부가 손상됐으면 미루는 것이다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { write, 읽, sha, git, 세상, 받기모듈 } = require('./lib/자동화서버받기판.cjs');

// ---------- 손글씨 이름 후보 ----------

test('손글씨이름 후보 받기(12-09 다국어): lang 검증 · 언어별 장부로 나눠 합치기 · 원격 반영이력 멱등 · 장부 없으면 미룸', async (t) => {
  const { 이름내보내기검증, 설정, 받기 } = 받기모듈();
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const 감싸 = (items) => ({ schema: 'synk-handwriting-export/v1', items });
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'en')])), true);
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Анужин', '아누진', 'mn')])), true, 'lang mn도 받는다');
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'fr')])), false, '모르는 언어 거절');
  assert.equal(이름내보내기검증(감싸([항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', ['en'])])), false, '배열 lang 거절');
  assert.equal(이름내보내기검증(감싸([{ ...항목('aaaaaaaaaaaaaaaa', 'Emma', '엠마', 'en'), author: 'x' }])), false, '6키 밖 거절');

  const 빈장부 = (언어) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [] }, null, 2) + '\n';
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 제작기록 = 'docs/마케팅/LAB_몽골이름_시험/게시/준비.json';
  const 영어기록 = 'docs/마케팅/LAB_손글씨이름_시험_en/게시/준비.json';
  const w = await 세상(t, { [상대('mn')]: 빈장부(null), [상대('en')]: 빈장부('en'), [상대('vi')]: 빈장부('vi'),
    [영어기록]: JSON.stringify({ 손글씨이름: { 이름: 'Emma' } }),
    [제작기록]: JSON.stringify({ 몽골이름: 'Анужин' }), 'docs/마케팅/LAB_몽골이름_시험/영상.mp4': '기존 제외 자료' });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  let 원격본문 = Buffer.from(JSON.stringify({ ...감싸([
    항목('1111111111111111', 'Анужин', '아누진'),
    항목('2222222222222222', 'Emma', '엠마', 'en'),
    항목('3333333333333333', 'Linh', '린', 'vi'),
    항목('4444444444444444', 'Brayden', '브레이덴', 'en'),
  ]), updatedAt: '2026-12-09T01:00:00Z' }, null, 2) + '\n');
  const 읽기목 = async (req) => {
    if (req.mode === 'list') return { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] };
    return { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] };
  };
  const 올려진 = [];
  let 올리기부름 = 0;
  const 올리기목 = (사본, 파일들, 메시지) => {
    올리기부름 += 1;
    assert.equal(읽(path.join(사본, 'src/a.js')), 'const a = 1;\n', '올리기 전 원래 시험 범위를 펼친다');
    assert.equal(fs.existsSync(path.join(사본, 'docs/마케팅/LAB_몽골이름_시험/영상.mp4')), false);
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 메시지, 내용 });
    // GC8: 바뀐 장부 경로 전체를 한 커밋 · 한 푸시로(파일마다 커밋하지 않는다)
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 원격커밋수 = () => Number(String(git(w.origin, 'rev-list', '--count', 'master')).trim());
  const 처음커밋수 = 원격커밋수();
  const 펼침기록 = [];
  const 사본치우기 = (c, dir) => {
    펼침기록.push([제작기록, 영어기록, 'src/a.js'].map((p) => fs.existsSync(path.join(dir, p))));
    받기모듈().사본치우기(c, dir);
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 사본치우기, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });

  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  assert.equal(올려진.length, 1, '바뀐 장부들을 한 커밋으로');
  assert.equal(올리기부름, 1, 'GD9 — c.올리기는 정확히 한 번 불린다');
  assert.equal(올려진[0].파일들.length, 3, 'GD10 — 바뀐 장부 3개(mn · en · vi)를 한 번에 넘긴다');
  assert.equal(원격커밋수() - 처음커밋수, 1, '원격에 실제로 늘어난 커밋도 하나');
  assert.deepEqual([...올려진[0].파일들].sort(), [상대('mn'), 상대('en'), 상대('vi')].sort());
  assert.equal(올려진[0].메시지, 'chore(lab): 댓글 이름 요청 자동 누적(다국어)');
  const 장부 = (l) => 올려진[0].내용[상대(l)];
  assert.deepEqual(장부('mn').후보.map((x) => x.이름), ['Анужин']);
  assert.equal(장부('mn').언어, undefined, 'mn 장부는 예전 꼴(언어 칸 없음)');
  assert.deepEqual(장부('en').후보.map((x) => x.이름).sort(), ['Brayden', 'Emma']);
  assert.equal(장부('en').언어, 'en');
  assert.deepEqual(장부('en').반영이력, ['2222222222222222', '4444444444444444'], '반영이력은 그 언어 장부에만');
  assert.deepEqual(장부('vi').후보.map((x) => [x.이름, x.한글]), [['Linh', '린']]);
  assert.deepEqual(장부('vi').반영이력, ['3333333333333333']);
  assert.equal(장부('mn').후보[0].제작됨, true, '먼저 꺼낸 제작 기록으로도 중복 제작을 막는다');
  assert.equal(장부('en').후보.find((x) => x.이름 === 'Emma').제작됨, true);

  // 로컬 이력 · 지문을 지워도 각 언어 장부의 원격 반영이력으로 중복 가산 0
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  fs.rmSync(cfg.자리.이름이력, { force: true });
  fs.rmSync(cfg.자리.이름지문, { force: true });
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 0, JSON.stringify(r2));
  assert.equal(올려진.length, 1, '원격 반영이력으로 다시 올리지 않는다');
  assert.equal(원격커밋수() - 처음커밋수, 1);

  // 장부가 없는 언어(ja)가 들면 아무 장부도 쓰지 않고 미룬다(fail-closed)
  원격본문 = Buffer.from(JSON.stringify({ ...감싸([항목('5555555555555555', 'Emma', '엠마', 'en'), 항목('6666666666666666', 'Haruto', '하루토', 'ja')]), updatedAt: '2026-12-09T02:00:00Z' }, null, 2) + '\n');
  const r3 = await 받기돌림();
  assert.equal(r3.코드, 1);
  assert.deepEqual(r3.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_MISSING)']);
  assert.equal(올려진.length, 1);
  assert.deepEqual(펼침기록, [[true, true, true], [true, true, false], [true, true, false]], '중복과 누락은 관련 없는 파일을 풀지 않는다');
});

test('GE2 — 원격 후보 장부 항목이 손상(요청수 「1,234」)이면 덮어쓰지 않고 미룬다', async (t) => {
  const { 받기 } = 받기모듈();
  const 상대 = 'docs/마케팅/기획장부/손글씨이름_후보_en.json';
  const 원장 = JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 언어: 'en', 설명: '시험', 갱신: '2026-12-08', 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: '1,234', 첫요청일: null, 최근요청일: null, 제작됨: false }] }, null, 2) + '\n';
  const w = await 세상(t, { [상대]: 원장 });
  const 본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: '2026-12-09T01:00:00Z', items: [{ keyHash: '7777777777777777', date: '2026-12-09', 이름: 'Liam', 한글: '리암', 음절: ['리', '암'], lang: 'en' }] }, null, 2) + '\n');
  const 읽기 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 본문.length, sha256: sha(본문), mtime: Date.now(), body: 본문.toString('base64') }] });
  let 올림 = 0;
  const r = await 받기({ 작업본: w.p.repo, 집: path.join(w.d, 'home'), 로컬: path.join(w.d, 'local'), 읽기, 올리기: () => { 올림 += 1; return { ok: true, error: null }; }, 알림: () => ({ ok: true }), 대기패치안함: true });
  assert.equal(r.코드, 1);
  assert.deepEqual(r.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)']);
  assert.equal(올림, 0);
});

test('GF1 · GF2 · GF3 · GF4 · GF5 · F3 — 언어별 로컬 캐시 키 · 30000 상한 · 거절 키 미기록 · 손상 원격 장부 미룸', async (t) => {
  const { 설정, 받기 } = 받기모듈();
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 빈장부 = (언어, 더 = {}) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [], ...더 }, null, 2) + '\n';
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const w = await 세상(t, { [상대('mn')]: 빈장부(null), [상대('en')]: 빈장부('en') });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  let 원격본문 = null;
  const 보냄 = (items, n) => { 원격본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: `2026-12-09T0${n}:00:00Z`, items }, null, 2) + '\n'); };
  const 읽기목 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] });
  const 올려진 = [];
  const 올리기목 = (사본, 파일들, 메시지) => {
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 내용 });
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });
  const seen = () => JSON.parse(읽(cfg.자리.이름이력)).seen;

  // GF1: 예전 평문 캐시(16-hex)는 mn으로만 인정한다 — 같은 키의 en 요청은 건너뛰지 않는다. 캐시 6000건(> 옛 상한 5000)도 잘리지 않는다(F3)
  const 옛캐시 = Array.from({ length: 6000 }, (_, i) => `en:${i.toString(16).padStart(16, '0')}`);
  write(cfg.자리.이름이력, JSON.stringify({ schema: 'synk-name-import-seen/v1', seen: ['8888888888888888', ...옛캐시] }));
  보냄([항목('8888888888888888', 'Анужин', '아누진'), 항목('8888888888888888', 'Emma', '엠마', 'en')], 1);
  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  assert.equal(올려진.length, 1);
  assert.deepEqual(올려진[0].파일들, [상대('en')], 'mn은 평문 캐시로 건너뛰고 en만 반영');
  assert.deepEqual(올려진[0].내용[상대('en')].반영이력, ['8888888888888888']);
  const s1 = seen();
  assert.ok(s1.includes('en:8888888888888888') && s1.includes('8888888888888888'));
  assert.equal(s1.length, 6002, 'F3 — 30000 상한 안에서 이력이 잘리지 않는다');
  assert.ok(s1.includes(옛캐시[0]), '먼저 온 이력도 남는다');

  // GF2: 변환에서 거절된 키는 원격 반영이력 · 로컬 캐시 어디에도 적지 않는다 → 같은 키로 고쳐 보내면 받아들인다
  fs.rmSync(cfg.자리.이름이력, { force: true });
  보냄([항목('9999999999999999', 'fuck', '퍽', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en')], 2);
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 0, JSON.stringify(r2));
  assert.equal(올려진.length, 2);
  const en2 = 올려진[1].내용[상대('en')];
  assert.deepEqual(en2.후보.map((x) => x.이름).sort(), ['Emma', 'Liam']);
  assert.deepEqual(en2.반영이력, ['8888888888888888', 'aaaaaaaaaaaaaaa1'], '거절된 9999… 키는 반영이력에 없다');
  assert.ok(!seen().includes('en:9999999999999999'), '거절된 키는 로컬 캐시에도 없다');
  보냄([항목('9999999999999999', 'Noah', '노아', 'en')], 3);
  const r3 = await 받기돌림();
  assert.equal(r3.코드, 0, JSON.stringify(r3));
  assert.equal(올려진.length, 3, '정정 재전송을 받아들인다');
  assert.ok(올려진[2].내용[상대('en')].반영이력.includes('9999999999999999'));
  assert.ok(seen().includes('en:9999999999999999'));

  // GF5 · GF3 · GF4: 원격 장부가 손상이면(반영이력 글자 · 16-hex 아닌 원소 · 같은 이름 두 줄 · 제작됨 "false") 덮어쓰지 않고 미룬다
  const 손상들 = [
    { 반영이력: 'aaaaaaaaaaaaaaaa' },
    { 반영이력: ['aaaaaaaaaaaaaaaa', 7] },
    { 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 1, 첫요청일: null, 최근요청일: null, 제작됨: false }, { 이름: 'emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 2, 첫요청일: null, 최근요청일: null, 제작됨: false }] },
    { 후보: [{ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 1, 첫요청일: null, 최근요청일: null, 제작됨: 'false' }] },
  ];
  for (const [i, 더] of 손상들.entries()) {
    w.커밋(상대('en'), 빈장부('en', 더), `손상 ${i}`);
    fs.rmSync(cfg.자리.이름이력, { force: true });
    보냄([항목(`bbbbbbbbbbbbbbb${i}`, 'Olivia', '올리비아', 'en')], 4 + i);
    const r = await 받기돌림();
    assert.equal(r.코드, 1, `손상 ${i}: ${JSON.stringify(r)}`);
    assert.deepEqual(r.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)'], `손상 ${i}`);
    assert.equal(올려진.length, 3, `손상 ${i} — 올리지 않는다`);
  }
});

test('2026-12-10 r2 GG4 · GG6 — 같은 파일의 같은 키는 앞 줄이 거절되면 뒤 정정본을 받고(둘 다 맞으면 한 번만), 원격 장부 언어 칸 false는 미룬다', async (t) => {
  const { 설정, 받기 } = 받기모듈();
  const 상대 = (l) => `docs/마케팅/기획장부/손글씨이름_후보${l === 'mn' ? '' : `_${l}`}.json`;
  const 빈장부 = (언어, 더 = {}) => JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', ...(언어 !== null ? { 언어 } : {}), 설명: '시험', 갱신: '2026-12-08', 후보: [], ...더 }, null, 2) + '\n';
  const 항목 = (keyHash, 이름, 한글, lang) => ({ keyHash, date: '2026-12-09', 이름, 한글, 음절: Array.from(한글), ...(lang ? { lang } : {}) });
  const w = await 세상(t, { [상대('mn')]: 빈장부(false), [상대('en')]: 빈장부('en') });
  const 집 = path.join(w.d, 'home'), 로컬 = path.join(w.d, 'local');
  const cfg = 설정({ 작업본: w.p.repo, 집, 로컬 });
  let 원격본문 = null;
  const 보냄 = (items, n) => { 원격본문 = Buffer.from(JSON.stringify({ schema: 'synk-handwriting-export/v1', updatedAt: `2026-12-09T0${n}:00:00Z`, items }, null, 2) + '\n'); };
  const 읽기목 = async (req) => (req.mode === 'list'
    ? { present: true, entries: [{ rel: 'name-queue/requests.json', size: 원격본문.length, mtime: Date.now() }] }
    : { files: [{ rel: 'name-queue/requests.json', size: 원격본문.length, sha256: sha(원격본문), mtime: Date.now(), body: 원격본문.toString('base64') }] });
  const 올려진 = [];
  const 올리기목 = (사본, 파일들, 메시지) => {
    const 내용 = Object.fromEntries(파일들.map((f) => [f, JSON.parse(읽(path.join(사본, ...f.split('/'))))]));
    올려진.push({ 파일들, 내용 });
    w.여럿커밋(Object.fromEntries(파일들.map((f) => [f, JSON.stringify(내용[f], null, 2) + '\n'])), 메시지);
    return { ok: true, error: null };
  };
  const 받기돌림 = () => 받기({ 작업본: w.p.repo, 집, 로컬, 읽기: 읽기목, 올리기: 올리기목, 알림: () => ({ ok: true }), 대기패치안함: true });
  보냄([항목('9999999999999999', 'fuck', '퍽', 'en'), 항목('9999999999999999', 'Noah', '노아', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en'), 항목('aaaaaaaaaaaaaaa1', 'Liam', '리암', 'en')], 1);
  const r1 = await 받기돌림();
  assert.equal(r1.코드, 0, JSON.stringify(r1));
  const en = 올려진[0].내용[상대('en')];
  assert.deepEqual(en.후보.map((x) => [x.이름, x.요청수]).sort(), [['Liam', 1], ['Noah', 1]], '정정본 Noah를 받고, 두 줄 Liam은 한 번만 센다');
  assert.deepEqual([...en.반영이력].sort(), ['9999999999999999', 'aaaaaaaaaaaaaaa1']);
  // GG6: mn 원격 장부의 언어 칸이 false면 mn으로 흘려보내지 않고 미룬다
  보냄([항목('bbbbbbbbbbbbbbb1', 'Анужин', '아누진')], 2);
  const r2 = await 받기돌림();
  assert.equal(r2.코드, 1, JSON.stringify(r2));
  assert.deepEqual(r2.요약.미룸, ['name-queue/requests.json(QUEUE_FILE_INVALID)']);
  assert.equal(올려진.length, 1);
});
