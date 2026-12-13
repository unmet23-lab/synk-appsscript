'use strict';
// 몽골 이름 → 한글(tools/lib/몽골이름한글.js)과 손글씨이름 수집(tools/손글씨이름수집.js) 시험.
// 댓글은 모두 지어낸 글이다(실제 댓글 · 작성자 정보 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const 이름 = require('../tools/lib/몽골이름한글.js');
const 수집 = require('../tools/손글씨이름수집.js');

const 저장소 = path.resolve(__dirname, '..');
const 도구 = path.join(저장소, 'tools', '손글씨이름수집.js');
const 임시 = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-name-${p}-`));

test('정본 사전 — 고유 키 77종 이상, 지시한 대표 이름이 모두 정확한 한글로 나온다', () => {
  assert.ok(Object.keys(이름.정본사전).length >= 77);
  assert.equal(new Set(Object.keys(이름.정본사전).map((k) => k.toLowerCase())).size, Object.keys(이름.정본사전).length);
  const 기대 = {
    'Бат-Эрдэнэ': '바트에르데네', 'Анужин': '아누진', 'Тэмүүлэн': '테물렌', 'Хулан': '훌란', 'Энхжин': '엥흐진', 'Номин': '노민',
    'Мөнх-Эрдэнэ': '뭉흐에르데네', 'Түшиг': '투시그', 'Энхсайхан': '엥흐사이한', 'Номин-Эрдэнэ': '노민에르데네', 'Солонго': '솔롱고', 'Болормаа': '볼로르마', 'Төгөлдөр': '투굴두르', 'Мишээл': '미셸', 'Гантулга': '간툴가',
    'Билгүүн': '빌군', 'Уянга': '오양가', 'Хүслэн': '후슬렌', 'Амина': '아미나', 'Эгшиглэн': '에그시글렌', 'Намуун': '나문', 'Тэнгис': '텡기스', 'Чингүүн': '칭군',
  };
  for (const [k, v] of Object.entries(기대)) {
    const r = 이름.변환하기(k);
    assert.equal(r.허용, true, k);
    assert.equal(r.한글, v, k);
    assert.equal(r.출처, '사전', k);
    assert.deepEqual(r.음절, Array.from(v), k);
  }
  // Мөнх 계열은 같은 「뭉흐」로 맞춘다
  for (const [k, v] of Object.entries(이름.정본사전)) if (/^Мөнх/.test(k)) assert.ok(String(v).startsWith('뭉흐'), k);
});

test('규칙 변환기 — 사전 밖 키릴 이름도 표기 원칙(장모음 · 받침 · ㄹㄹ · нг · ш)대로 바뀌고 사전 표기 대부분과 맞는다', () => {
  const 기대 = { 'Тамир': '타미르', 'Оргил': '오르길', 'Хишигбаяр': '히시그바야르', 'Түвшинжаргал': '투브신자르갈', 'Шижир': '시지르' };
  // 2026-12-08 — Нарангэрэл · Хонгорзул은 정본 사전에 들어갔다(Нарангэрэл은 관례 「나란게렐」). 규칙 변환기 출력 자체는 그대로다.
  assert.equal(이름.규칙변환('Нарангэрэл').join(''), '나랑게렐');
  assert.equal(이름.규칙변환('Хонгорзул').join(''), '홍고르줄');
  assert.deepEqual([이름.변환하기('Нарангэрэл').한글, 이름.변환하기('Нарангэрэл').출처], ['나란게렐', '사전']);
  assert.deepEqual([이름.변환하기('Хонгорзул').한글, 이름.변환하기('Хонгорзул').출처], ['홍고르줄', '사전']);
  for (const [k, v] of Object.entries(기대)) {
    const r = 이름.변환하기(k);
    assert.equal(r.허용, true, k);
    assert.equal(r.출처, '규칙', k);
    assert.equal(r.한글, v, k);
  }
  // 규칙만으로도 사전 표기와 같은 이름(관례 표기 몇을 빼고)
  for (const k of ['Бат-Эрдэнэ', 'Анужин', 'Тэмүүлэн', 'Хулан', 'Энхжин', 'Номин', 'Солонго', 'Болормаа', 'Төгөлдөр', 'Мишээл', 'Гантулга', 'Билгүүн', 'Хүслэн', 'Эгшиглэн', 'Намуун', 'Тэнгис', 'Чингүүн', 'Батбаяр']) {
    const v = 이름.정본사전[k];
    assert.equal(이름.규칙변환(k).join(''), v, k);
  }
  // 음절분해는 완성형 음절마다 초 · 중 · 종성
  const r = 이름.변환하기('Тамир');
  assert.deepEqual(r.음절분해[2], { 음절: '르', 초성: 'ㄹ', 중성: 'ㅡ', 종성: '' });
  assert.deepEqual(이름.변환하기('Хулан').음절분해[0], { 음절: '훌', 초성: 'ㅎ', 중성: 'ㅜ', 종성: 'ㄹ' });
});

test('하이픈 이름 · 사전 조각 잇기 · 라틴 표기(ö · ü 포함) — 띄어 쓴 두 마디는 받지 않는다', () => {
  assert.equal(이름.변환하기('Бат-Эрдэнэ').한글, '바트에르데네');
  assert.equal(이름.변환하기('Бат Эрдэнэ').사유, '전체 이름(부칭 · 2어절 이상)');
  assert.equal(이름.변환하기('Temüülen').한글, '테물렌');
  assert.equal(이름.변환하기('Temüülen').이름, 'Тэмүүлэн');
  assert.equal(이름.변환하기('Mönkh-Erdene').한글, '뭉흐에르데네');
  assert.equal(이름.변환하기('Mönkh-Erdene').이름, 'Мөнх-Эрдэнэ');
  assert.equal(이름.변환하기('бат-эрдэнэ').이름, 'Бат-Эрдэнэ');
  const 조각 = 이름.변환하기('Анар-Тамир');
  assert.equal(조각.한글, '아나르타미르');
  assert.equal(조각.출처, '규칙');
  assert.equal(이름.변환하기('Anujin').한글, '아누진');
  assert.equal(이름.변환하기('Bat-Erdene').한글, '바트에르데네');
});

test('요청 문장에서 이름 토큰만 뽑는다', () => {
  assert.equal(이름.이름뽑기('Миний нэр Анужин'), 'Анужин');
  assert.equal(이름.이름뽑기('Анужин бичиж өгөөч 🙏🙏'), 'Анужин');
  assert.equal(이름.이름뽑기('  Бат-Эрдэнэ!!! '), 'Бат-Эрдэнэ');
  assert.equal(이름.이름뽑기('Намайг Хулан гэдэг. Солонгос үсгээр бичээрэй'), 'Хулан');
  assert.equal(이름.이름뽑기('my name is Anujin pls'), 'Anujin');
  assert.equal(이름.이름뽑기('😍😍👏'), null);
  const r = 이름.변환하기('Миний нэр Анужин 😊');
  assert.equal(r.원래이름, 'Анужин');
  assert.equal(이름.답글문구(r), 'Анужин → 아누진 ✍️');
});

test('답글 문구 — 하나면 「이름 → 한글 ✍️」, 둘로 갈리면 「한글1 / 한글2」', () => {
  assert.equal(이름.답글문구(이름.변환하기('Хулан')), 'Хулан → 훌란 ✍️');
  assert.equal(이름.답글문구(이름.변환하기('Наран')), 'Наран → 나란 / 나랑 ✍️');
  assert.throws(() => 이름.답글문구({ 허용: false, 사유: 'x' }));
});

test('안전 필터 — 욕설 · 유명인 · 전화 · 메일 · 주소 · 핸들 · 3어절 · 머리글자 · 남의 이름 · 길이 · 스팸은 거절', () => {
  const 거절 = {
    'сука': '금지어 · 욕설',
    'fuck you': '금지어 · 욕설',
    'Чингис': '유명인 · 정치인',
    'Чингис хаан бичээч': '유명인 · 정치인',
    'Путин': '유명인 · 정치인',
    'Трамп': '유명인 · 정치인',
    'BTS': '유명인 · 정치인',
    'Миний нэр Анужин 99112233': '숫자 · 전화번호',
    '+976 9911 2233': '숫자 · 전화번호',
    'test@example.com': '연락처 · 핸들 · 주소',
    'https://example.com/x': '연락처 · 핸들 · 주소',
    '@someone_handle Анужин': '연락처 · 핸들 · 주소',
    'Батын Анужин Болд': '전체 이름(부칭 · 2어절 이상)',
    'Б. Анужин': '전체 이름(부칭 · 2어절 이상)',
    'Батын Анужин': '전체 이름(부칭 · 2어절 이상)',
    'Оюун Эрдэнэ': '전체 이름(부칭 · 2어절 이상)',
    'Миний аавын нэр Анужин': '남의 이름',
    'Миний ээжийн нэр Номин': '남의 이름',
    'Багшийн нэр Хулан': '남의 이름',
    'Дүүгийн нэр Тамир': '남의 이름',
    'Chingis': '유명인 · 정치인',
    'Chingiis': '유명인 · 정치인',
    'Tramp': '유명인 · 정치인',
    'Battulga': '유명인 · 정치인',
    'Elbegdorj': '유명인 · 정치인',
    'Chimin': '유명인 · 정치인',
    'Suka': '금지어 · 욕설',
    'Pizda': '금지어 · 욕설',
    'Миний нэр Анужин ９９１１２２３３': '숫자 · 전화번호',
    'Анужин example.edu': '연락처 · 핸들 · 주소',
    'Хулан school.ac.mn': '연락처 · 핸들 · 주소',
    'Гоё бичлэг байна': '일반 감상 댓글',
    'Солонгос хэл сурмаар байна': '일반 감상 댓글',
    'Nice video!': '일반 감상 댓글',
    'Nice video': '일반 감상 댓글',
    'Wow amazing': '일반 감상 댓글',
    'Tamir': '이름 요청 아님(라틴 낱말 단독)',
    'Beautiful Mongolia': '이름 요청 아님(라틴 낱말 단독)',
    'Nice Bold Erdene': '전체 이름(부칭 · 2어절 이상)',
    'Миний найзын нэр Хулан': '남의 이름',
    'Ээжийн нэр Номин': '남의 이름',
    'А': '너무 짧음(2자 미만)',
    'Ааааааааааааааааааааааааааааа': '너무 김(24자 초과)',
    'Хшщбв': '이름 꼴 아님(모음 없음)',
    'Ану진': '이름 꼴 아님(키릴 · 라틴 글자만)',
    'Anuжин': '이름 꼴 아님(키릴 · 라틴 글자만)',
    'Аааана': '이름 꼴 아님(같은 글자 되풀이)',
    '': '빈 글',
    '😍👍': '이름을 찾지 못함',
  };
  for (const [글, 사유] of Object.entries(거절)) {
    const r = 이름.변환하기(글);
    assert.equal(r.허용, false, 글);
    assert.equal(r.사유, 사유, 글);
    assert.equal(이름.안전검사(글).허용, false, 글);
  }
  // 「Чингүүн」은 유명인 「Чингис」과 앞머리가 비슷해도 막지 않는다
  assert.equal(이름.변환하기('Чингүүн').허용, true);
  assert.deepEqual(이름.안전검사('Миний нэр Хулан'), { 허용: true, 사유: null });
  // 라틴 단독 낱말은 사전에 있거나 이름 요청 신호어가 있을 때만
  assert.equal(이름.변환하기('Anujin').한글, '아누진');
  for (const 글 of ['my name is Tamir', 'minii ner Tamir', 'Tamir bichij ogooch', 'write Tamir in korean', 'Миний нэр Tamir']) {
    const r = 이름.변환하기(글);
    assert.equal(r.허용, true, 글);
    assert.equal(r.한글, '타미르', 글);
  }
  assert.equal(이름.변환하기('Гоё бичлэг байна! Миний нэр Анужин').한글, '아누진');
});

// ─────────────────────────────── 수집 ───────────────────────────────
function 편만들기(마케팅, 폴더, { md = '', 준비 = null, config = null } = {}) {
  const d = path.join(마케팅, 폴더);
  fs.mkdirSync(path.join(d, '게시'), { recursive: true });
  if (md) fs.writeFileSync(path.join(d, '기획.md'), md);
  if (준비) fs.writeFileSync(path.join(d, '게시', '준비.json'), JSON.stringify(준비));
  if (config) { fs.mkdirSync(path.join(d, 'remotion', 'src', 'name'), { recursive: true }); fs.writeFileSync(path.join(d, 'remotion', 'src', 'name', 'config.ts'), config); }
  return d;
}

const PII표식 = ['synthetic_author', 'fake_handle_77', 'profile.example', 'UID-PII-123', '가상작성자'];
const 댓글묶음 = () => ({
  comments: [
    { commentId: 'c1', text: 'Миний нэр Анужин', author: 'synthetic_author', authorHandle: '@fake_handle_77', profileUrl: 'https://profile.example/u', userId: 'UID-PII-123' },
    { commentId: 'c2', text: 'Анужин бичиж өгөөч 🙏', author: '가상작성자' },
    { commentId: 'c3', 댓글: 'Тамир', username: 'fake_handle_77' },
    { commentId: 'c4', text: 'Батбаяр' },
    { commentId: 'c5', text: 'Путин' },
    { commentId: 'c6', text: '99112233 залга' },
    { commentId: 'c7', text: 'Гоё бичлэг байна! 👍👍 Миний найзын нэр Хулан' },
  ],
});

test('수집 — 이름 요청을 장부에 더하고, PII는 장부 · 답글 출력 · 답글기록 · 결과 어디에도 없다', () => {
  const d = 임시('collect');
  const 마케팅 = path.join(d, 'docs', '마케팅');
  편만들기(마케팅, 'LAB_몽골이름한글2_mn_20261207', { md: '# 몽골 이름 — Батбаяр(3음절) → 바트바야르(5음절)\nБат → 바트 풀이' });
  const 후보파일 = path.join(d, '후보.json');
  const 입력 = path.join(d, '댓글.json');
  fs.writeFileSync(입력, JSON.stringify(댓글묶음()));
  const 답글기록 = path.join(d, '편', '게시', '답글기록.json');
  const 답글출력 = path.join(os.tmpdir(), `synk-reply-${process.pid}-${Date.now()}.json`);
  try {
    const r = 수집.수집하기({ 입력, 후보파일, 답글출력, 답글기록, 마케팅폴더: 마케팅, 날짜: '2026-12-08' });
    assert.equal(r.읽은댓글, 7);
    assert.equal(r.답글수, 4);
    assert.deepEqual(r.거절, { '유명인 · 정치인': 1, '숫자 · 전화번호': 1, '남의 이름': 1 });
    const 장부 = JSON.parse(fs.readFileSync(후보파일, 'utf8'));
    assert.equal(장부.schema, 'synk-handwriting-name-queue/v1');
    assert.deepEqual(장부.후보.map((x) => [x.이름, x.요청수, x.제작됨]), [['Анужин', 2, false], ['Батбаяр', 1, true], ['Тамир', 1, false]]);
    for (const x of 장부.후보) assert.deepEqual(Object.keys(x).sort(), ['음절', '이름', '제작됨', '첫요청일', '최근요청일', '요청수', '한글'].sort());
    const 답 = JSON.parse(fs.readFileSync(답글출력, 'utf8'));
    assert.deepEqual(답.답글.map((x) => x.commentId), ['c1', 'c2', 'c3', 'c4']);
    assert.equal(답.답글[0].답글, 'Анужин → 아누진 ✍️');
    assert.deepEqual(Object.keys(답.답글[0]).sort(), ['commentId', '답글'].sort());
    const 기록 = JSON.parse(fs.readFileSync(답글기록, 'utf8'));
    assert.deepEqual(기록.날짜별건수, { '2026-12-08': 4 });
    for (const 글 of [fs.readFileSync(후보파일, 'utf8'), fs.readFileSync(답글출력, 'utf8'), fs.readFileSync(답글기록, 'utf8'), JSON.stringify(r)]) {
      for (const p of PII표식) assert.equal(글.includes(p), false, p);
    }
    // 답글기록에는 이름이 없다(건수만)
    for (const n of ['Анужин', 'Тамир', 'Батбаяр', '아누진']) assert.equal(fs.readFileSync(답글기록, 'utf8').includes(n), false, n);
    // 다음 날 다시 — 건수는 날짜별로 더하고 기존 칸은 지킨다
    수집.수집하기({ 댓글들: [{ text: 'Тамир' }, 'Номин'], 후보파일, 답글기록, 기록확정: true, 마케팅폴더: 마케팅, 날짜: '2026-12-09' });
    const 기록2 = JSON.parse(fs.readFileSync(답글기록, 'utf8'));
    assert.deepEqual(기록2.날짜별건수, { '2026-12-08': 4, '2026-12-09': 2 });
    const 타미르 = JSON.parse(fs.readFileSync(후보파일, 'utf8')).후보.find((x) => x.이름 === 'Тамир');
    assert.deepEqual([타미르.요청수, 타미르.첫요청일, 타미르.최근요청일], [2, '2026-12-08', '2026-12-09']);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
    fs.rmSync(답글출력, { force: true });
  }
});

test('답글기록 — 기존 날짜별 기록 칸은 남기고 날짜별건수만 더한다', () => {
  const d = 임시('replylog');
  const 기록파일 = path.join(d, '답글기록.json');
  fs.writeFileSync(기록파일, JSON.stringify({ 설명: '기존', 날짜별: [{ 날짜: '2026-11-01', 답글: 1 }] }));
  try {
    수집.수집하기({ 댓글들: ['Хулан', 'Номин', 'сука'], 후보파일: path.join(d, '후보.json'), 답글기록: 기록파일, 기록확정: true, 마케팅폴더: path.join(d, '없음'), 날짜: '2026-12-08' });
    const j = JSON.parse(fs.readFileSync(기록파일, 'utf8'));
    assert.equal(j.설명, '기존');
    assert.deepEqual(j.날짜별, [{ 날짜: '2026-11-01', 답글: 1 }]);
    assert.deepEqual(j.날짜별건수, { '2026-12-08': 2 });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('답글기록 — 답글출력도 --기록확정도 없으면 건수를 더하지 않고, 같은 commentId는 한 번만 센다', () => {
  const d = 임시('replyguard');
  const 기록파일 = path.join(d, '답글기록.json');
  const 후보파일 = path.join(d, '후보.json');
  const 답글출력 = path.join(d, '답글.json');
  try {
    const r = 수집.수집하기({ 댓글들: ['Хулан', 'Номин'], 후보파일, 답글기록: 기록파일, 마케팅폴더: path.join(d, '없음'), 날짜: '2026-12-08' });
    assert.equal(r.답글기록반영, false);
    assert.equal(fs.existsSync(기록파일), false);
    const 중복 = [{ commentId: 'x1', text: 'Хулан' }, { commentId: 'x1', text: 'Хулан' }, { commentId: 'x2', text: 'Номин' }, { commentId: 'x2', text: 'Тамир' }];
    const r2 = 수집.수집하기({ 댓글들: 중복, 후보파일, 답글출력, 답글기록: 기록파일, 마케팅폴더: path.join(d, '없음'), 날짜: '2026-12-09' });
    assert.equal(r2.답글기록반영, true);
    assert.equal(r2.중복댓글, 2);
    assert.equal(r2.답글수, 2);
    assert.deepEqual(JSON.parse(fs.readFileSync(기록파일, 'utf8')).날짜별건수, { '2026-12-09': 2 });
    assert.deepEqual(JSON.parse(fs.readFileSync(답글출력, 'utf8')).답글.map((x) => x.commentId), ['x1', 'x2']);
    const 수 = Object.fromEntries(수집.장부읽기(후보파일).후보.map((x) => [x.이름, x.요청수]));
    assert.deepEqual(수, { 'Хулан': 2, 'Номин': 2 });
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('답글기록 형식이 틀리면(배열 · 날짜별건수 배열 · 깨진 JSON) 덮어쓰지 않고, 후보 장부도 쓰기 전에 멈춘다', () => {
  const d = 임시('replybad');
  const 후보파일 = path.join(d, '후보.json');
  try {
    for (const [이름, 원] of [['배열', '[1,2]'], ['건수배열', JSON.stringify({ 날짜별건수: [3] })], ['깨짐', '{ "x": ']]) {
      const 기록파일 = path.join(d, `${이름}.json`);
      fs.writeFileSync(기록파일, 원);
      assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일, 답글기록: 기록파일, 기록확정: true, 마케팅폴더: path.join(d, '없음'), 날짜: '2026-12-08' }), /답글기록/);
      assert.equal(fs.readFileSync(기록파일, 'utf8'), 원, 이름);
      assert.equal(fs.existsSync(후보파일), false, 이름);
    }
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('잠금 DB는 공개 저장소 밖 OS 임시 폴더(synk-name-locks/<해시>.lock.sqlite)에 둔다', () => {
  const p = 수집.잠금경로(수집.기본후보파일);
  assert.equal(path.dirname(p), path.join(os.tmpdir(), 'synk-name-locks'));
  assert.match(path.basename(p), /^[0-9a-f]{24}\.lock\.sqlite$/);
  assert.notEqual(수집.잠금경로(path.join(os.tmpdir(), 'a.json')), p);
});

test('답글 출력 경로 — 「..보관」 같은 이름은 저장소 밖으로 오판하지 않고, 저장소를 가리키는 링크로 빠져나가지 못한다', (t) => {
  const d = 임시('repo');
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 뿌리 = path.join(d, 'repo');
  fs.mkdirSync(path.join(뿌리, '..보관'), { recursive: true });
  fs.mkdirSync(path.join(뿌리, '.tmp'), { recursive: true });
  assert.throws(() => 수집.답글출력경로확인(path.join(뿌리, '..보관', 'r.json'), { 저장소뿌리: 뿌리 }), /공개 저장소/);
  assert.equal(수집.답글출력경로확인(path.join(뿌리, '.tmp', 'r.json'), { 저장소뿌리: 뿌리 }), path.join(뿌리, '.tmp', 'r.json'));
  const 밖 = path.join(d, '밖');
  fs.mkdirSync(밖);
  assert.equal(수집.답글출력경로확인(path.join(밖, 'r.json'), { 저장소뿌리: 뿌리 }), path.join(밖, 'r.json'));
  // 저장소 밖의 링크가 저장소 docs/를 가리키면 막는다
  fs.mkdirSync(path.join(뿌리, 'docs'));
  const 링크 = path.join(d, '링크');
  try { fs.symlinkSync(path.join(뿌리, 'docs'), 링크, 'junction'); } catch { t.diagnostic('링크를 만들 수 없는 환경 — 링크 검사만 생략'); return; }
  assert.throws(() => 수집.답글출력경로확인(path.join(링크, '새폴더', 'r.json'), { 저장소뿌리: 뿌리 }), /공개 저장소/);
});

test('답글 출력은 공개 저장소 안(docs/ 등)에 쓰지 않는다 — .tmp/와 저장소 밖만', () => {
  assert.throws(() => 수집.답글출력경로확인(path.join(저장소, 'docs', '답글.json')), /공개 저장소/);
  assert.throws(() => 수집.답글출력경로확인(path.join(저장소, 'tools', 'x.json')), /공개 저장소/);
  assert.throws(() => 수집.답글출력경로확인(path.join(저장소, '.tmp')), /공개 저장소/);
  assert.equal(수집.답글출력경로확인(path.join(저장소, '.tmp', 'r.json')), path.join(저장소, '.tmp', 'r.json'));
  const 밖 = path.join(os.tmpdir(), 'r.json');
  assert.equal(수집.답글출력경로확인(밖), path.resolve(밖));
  // 막히면 장부도 건드리지 않는다
  const d = 임시('guard');
  try {
    assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: path.join(d, '후보.json'), 답글출력: path.join(저장소, 'docs', 'x.json'), 마케팅폴더: d }), /공개 저장소/);
    assert.equal(fs.existsSync(path.join(d, '후보.json')), false);
    assert.equal(fs.existsSync(path.join(저장소, 'docs', 'x.json')), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('이미 만든 이름은 다음후보에서 빠진다 — 기획.md 화살표 · 준비.json 칸 · config.ts mongolian', () => {
  const d = 임시('made');
  const 마케팅 = path.join(d, '마케팅');
  편만들기(마케팅, 'LAB_몽골이름한글_mn_20261027', { md: '예시 Цэцэг → 체첵 · Батбаяр → 바트바야르 · Бат → 바트' });
  편만들기(마케팅, 'LAB_손글씨이름_mn_20261209', { 준비: { 브랜드: 'LAB', 형식: '손글씨이름', 손글씨이름: { 이름: 'Анужин' } } });
  편만들기(마케팅, 'LAB_손글씨이름_mn_20261210', { config: "export const config = { mongolian: 'Хулан', hangul: '훌란' };" });
  편만들기(마케팅, 'LAB_다른편_20261210', { md: 'Номин → 노민' });
  const 후보파일 = path.join(d, '후보.json');
  try {
    const 만든 = 수집.제작된이름들(마케팅);
    assert.deepEqual([...만든].sort(), ['Анужин', 'Батбаяр', 'Хулан', 'Цэцэг'].sort());
    수집.수집하기({ 댓글들: ['Анужин', 'Анужин', 'Анужин', 'Хулан', 'Хулан', 'Номин', 'Тамир', 'Тамир'], 후보파일, 마케팅폴더: 마케팅, 날짜: '2026-12-08' });
    const 다음 = 수집.다음후보({ 수: 3, 후보파일, 마케팅폴더: 마케팅 });
    assert.deepEqual(다음.map((x) => [x.이름, x.요청수]), [['Тамир', 2], ['Номин', 1]]);
    assert.deepEqual(다음[0], { 이름: 'Тамир', 한글: '타미르', 음절: ['타', '미', '르'], 요청수: 2, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false });
    const 장부 = 수집.장부읽기(후보파일);
    assert.equal(장부.후보.find((x) => x.이름 === 'Анужин').제작됨, true);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('정본 장부(운영 파일) — 상태와 상관없이 스키마 · 허용 칸 · 정렬 · PII 없음만 본다', () => {
  const 원 = fs.readFileSync(수집.기본후보파일, 'utf8');
  const 장부 = 수집.장부읽기(수집.기본후보파일);
  assert.equal(장부.schema, 'synk-handwriting-name-queue/v1');
  const 정렬 = [...장부.후보].sort((a, b) => (b.요청수 - a.요청수) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0));
  assert.deepEqual(장부.후보.map((x) => x.이름), 정렬.map((x) => x.이름));
  const 허용칸 = new Set(['이름', '한글', '음절', '요청수', '첫요청일', '최근요청일', '제작됨', '출처']);
  for (const x of 장부.후보) {
    for (const k of Object.keys(x)) assert.ok(허용칸.has(k), k);
    assert.equal(typeof x.이름, 'string');
    assert.equal(typeof x.한글, 'string');
    assert.ok(Array.isArray(x.음절));
    assert.ok(Number.isInteger(x.요청수) && x.요청수 >= 0);
  }
  assert.ok(!/[A-Za-z]:\\Users|\/home\/|\/Users\/|@[A-Za-z0-9_.]+|commentId|author|userId|https?:\/\//.test(원));
});

test('장부 사본 — 초기시드 5개 · 제작된 이름 · 다음후보 · 제외(다시 세우는 자기 편)', () => {
  const d = 임시('ledger');
  const 마케팅 = path.join(d, '마케팅');
  편만들기(마케팅, 'LAB_몽골이름한글_mn_20261027', { md: 'Батбаяр → 바트바야르' });
  편만들기(마케팅, 'LAB_손글씨이름_mn_20261209', { 준비: { 손글씨이름: { 이름: 'Номин' } } });
  const 후보파일 = path.join(d, '후보.json');
  const 시드 = ['Анужин', 'Хулан', 'Тэмүүлэн', 'Номин', 'Солонго'].map((n) => ({ ...이름.변환하기(n), 요청수: 0 }));
  const 장부 = { schema: 수집.장부스키마, 설명: '시험', 갱신: '2026-12-07', 후보: [
    ...시드.map((r) => ({ 이름: r.이름, 한글: r.한글, 음절: r.음절, 요청수: 0, 첫요청일: null, 최근요청일: null, 제작됨: false, 출처: '초기시드' })),
    { 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'], 요청수: 0, 첫요청일: null, 최근요청일: null, 제작됨: true },
  ] };
  fs.writeFileSync(후보파일, JSON.stringify(장부));
  try {
    const 읽은 = 수집.장부읽기(후보파일);
    assert.equal(읽은.후보.filter((x) => x.출처 === '초기시드').length, 5);
    for (const x of 읽은.후보) assert.equal(이름.변환하기(x.이름).한글, x.한글);
    const 다음 = 수집.다음후보({ 수: 2, 후보파일, 마케팅폴더: 마케팅 });
    assert.equal(다음.length, 2);
    assert.ok(다음.every((x) => !x.제작됨 && x.이름 !== 'Номин' && x.이름 !== 'Батбаяр'));
    const 다시 = 수집.다음후보({ 수: 10, 후보파일, 마케팅폴더: 마케팅, 제외: ['Номин'] });
    assert.ok(다시.some((x) => x.이름 === 'Номин'));
    assert.ok(!다시.some((x) => x.이름 === 'Батбаяр'));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('OS잠금 동시 수집 — 프로세스 여섯이 같은 장부에 동시에 써도 요청 수를 잃지 않는다', async () => {
  const d = 임시('race');
  const 후보파일 = path.join(d, '후보.json');
  const 입력 = path.join(d, '댓글.json');
  fs.writeFileSync(입력, JSON.stringify(['Анужин', 'Тамир', 'Тамир', 'Оргил', 'Хулан']));
  const N = 6;
  try {
    const 끝 = await Promise.all(Array.from({ length: N }, () => new Promise((res) => {
      const p = spawn(process.execPath, [도구, '수집', '--입력', 입력, '--후보파일', 후보파일, '--마케팅폴더', path.join(d, '없음'), '--날짜', '2026-12-08', '--json'], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      p.stdout.on('data', (b) => { out += b; });
      p.stderr.on('data', (b) => { err += b; });
      p.on('close', (code) => res({ code, out, err }));
    })));
    for (const r of 끝) assert.equal(r.code, 0, r.err);
    const 장부 = 수집.장부읽기(후보파일);
    const 수 = Object.fromEntries(장부.후보.map((x) => [x.이름, x.요청수]));
    assert.deepEqual(수, { 'Анужин': N, 'Тамир': 2 * N, 'Оргил': N, 'Хулан': N });
    assert.deepEqual(장부.후보.map((x) => x.이름), ['Тамир', 'Анужин', 'Оргил', 'Хулан']);
    // 임시 파일이 남지 않는다
    assert.deepEqual(fs.readdirSync(d).filter((f) => f.includes('.tmp-')), []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('CLI — 변환 · 다음후보 · 잘못된 입력', () => {
  const r = spawnSync(process.execPath, [도구, '변환', 'Бат-Эрдэнэ', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.한글, '바트에르데네');
  assert.deepEqual(j.음절, ['바', '트', '에', '르', '데', '네']);
  const 글 = spawnSync(process.execPath, [도구, '변환', 'Хулан'], { encoding: 'utf8' });
  assert.equal(글.stdout.trim(), 'Хулан → 훌란 ✍️');
  const 막힘 = spawnSync(process.execPath, [도구, '변환', 'Путин'], { encoding: 'utf8' });
  assert.equal(막힘.status, 1);
  assert.match(막힘.stdout, /유명인/);
  const d = 임시('cli');
  try {
    const 후보파일 = path.join(d, '후보.json');
    수집.수집하기({ 댓글들: ['Хулан', 'Номин', 'Номин'], 후보파일, 마케팅폴더: path.join(d, '없음'), 날짜: '2026-12-08' });
    const 다음 = spawnSync(process.execPath, [도구, '다음후보', '--수', '2', '--후보파일', 후보파일, '--마케팅폴더', path.join(d, '없음'), '--json'], { encoding: 'utf8' });
    assert.equal(다음.status, 0, 다음.stderr);
    assert.deepEqual(JSON.parse(다음.stdout).map((x) => x.이름), ['Номин', 'Хулан']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
  const 모름 = spawnSync(process.execPath, [도구, '수집', '--모름'], { encoding: 'utf8' });
  assert.equal(모름.status, 2);
  const 없음 = spawnSync(process.execPath, [도구, '수집'], { encoding: 'utf8' });
  assert.equal(없음.status, 1);
  assert.match(없음.stderr, /--입력/);
});

// ─────────────────────────────── 3차 마감(1절 · 4절) ───────────────────────────────
test('CC2 · GC6 — 공백 붙은 구분 줄표는 공백으로, 글자 사이 하이픈 · 유니코드 하이픈은 이름 연결로 본다', () => {
  for (const 글 of ['Миний нэр - Анужин', 'Анужин - бичиж өгөөч', 'Миний нэр – Анужин', 'Миний нэр —Анужин', 'Анужин— бичиж өгөөч']) {
    assert.equal(이름.이름뽑기(글), 'Анужин', 글);
    assert.equal(이름.변환하기(글).한글, '아누진', 글);
  }
  for (const 글 of ['Бат‑Эрдэнэ', 'Бат‐Эрдэнэ', 'Бат-Эрдэнэ']) {
    const r = 이름.변환하기(글);
    assert.equal(r.허용, true, 글);
    assert.equal(r.이름, 'Бат-Эрдэнэ', 글);
    assert.equal(r.한글, '바트에르데네', 글);
  }
});

test('GC2 — 전각 ＠ · 글자에 붙은 @핸들도 연락처로 거절한다', () => {
  for (const 글 of ['hi@Anujin', '＠Anujin', 'Анужин＠Хулан', 'Миний нэр Анужин @x']) {
    assert.equal(이름.변환하기(글).사유, '연락처 · 핸들 · 주소', 글);
  }
});

test('CC1 · GC4 — 일반 감상 · 화제어 문장은 거절하고, 이름 요청 신호어가 있을 때만 라틴 미등록 이름을 받는다', () => {
  for (const 글 of ['I love Korean food', 'I love Korean language', 'Korean music is so cool', 'Маш гоё байна шүү!', 'Гоё байна шүү', 'Аймар гоё', 'Хаха супер', 'Үнэхээр мундаг юмаа', 'Маш гоё Оргил шүү']) {
    const r = 이름.변환하기(글);
    assert.equal(r.허용, false, 글);
    assert.equal(r.사유, '일반 감상 댓글', 글);
  }
  assert.equal(이름.변환하기('I love Korean pizza').사유, '이름 요청 아님(라틴 낱말 단독)');
  assert.equal(이름.변환하기('Tamir solongos').사유, '이름 요청 아님(라틴 낱말 단독)');
  assert.equal(이름.변환하기('my name is Temüülen').한글, '테물렌');
  assert.equal(이름.변환하기('Minii ner Anujin').한글, '아누진');
  assert.equal(이름.변환하기('call me Tamir').한글, '타미르');
  // 1어절 단독 키릴 이름 · 사전 이름 · 신호어가 있는 문장은 그대로 받는다
  for (const [글, 한글] of [['Анужин', '아누진'], ['Бат-Эрдэнэ', '바트에르데네'], ['Оргил', '오르길'], ['Оргил бичиж өгөөч', '오르길'], ['Сайн байна уу Анужин', '아누진']]) {
    assert.equal(이름.변환하기(글).한글, 한글, 글);
  }
});

test('GC5 — Төгс는 감상말이 아니고, 자기소개 구문이 있으면 Сайхан · Баяр도 이름으로 받는다', () => {
  assert.equal(이름.변환하기('Намайг Төгс гэдэг').이름, 'Төгс');
  assert.equal(이름.변환하기('Төгс').허용, true);
  assert.equal(이름.변환하기('Намайг Сайхан гэдэг').이름, 'Сайхан');
  assert.equal(이름.변환하기('Миний нэр Баяр').이름, 'Баяр');
  assert.equal(이름.변환하기('Сайхан бичиж өгөөч').이름, 'Сайхан');
  // 자기소개가 없으면 여전히 감상이다
  assert.equal(이름.변환하기('Сайхан бичлэг байна').사유, '일반 감상 댓글');
  // 감상과 이름이 함께면 이름만 뽑는다
  assert.equal(이름.변환하기('Сайхан бичлэг! Миний нэр Анужин').이름, 'Анужин');
});

test('CC3 · GC7 · GC8 — 하이픈 뺀 붙임 꼴 · 라틴 중복 글자 축약 · 라틴→키릴 뒤 가족어도 다시 막는다', () => {
  assert.equal(이름.변환하기('Пу-тин').사유, '유명인 · 정치인');
  assert.equal(이름.변환하기('Тра-мп').사유, '유명인 · 정치인');
  assert.equal(이름.변환하기('су-ка').사유, '금지어 · 욕설');
  assert.equal(이름.변환하기('my name is Truump').사유, '유명인 · 정치인');
  assert.equal(이름.변환하기('my name is Puttin').사유, '유명인 · 정치인');
  assert.equal(이름.변환하기('minii eej').사유, '남의 이름');
  assert.equal(이름.변환하기('my name is Aav').사유, '남의 이름');
  // 정본 사전 이름은 하나도 막히지 않는다
  for (const k of Object.keys(이름.정본사전)) assert.equal(이름.변환하기(k).허용, true, k);
});

test('GD16 · GD18 — 답글출력이 심볼릭 링크 · 기존 디렉터리면 쓰기 전에 거절하고 장부를 건드리지 않는다', (t) => {
  const d = 임시('gd16');
  try {
    const 대상 = path.join(d, '진짜.json');
    fs.writeFileSync(대상, '{}');
    const 링크 = path.join(d, '링크.json');
    try { fs.symlinkSync(대상, 링크); } catch { t.diagnostic('심볼릭 링크를 만들 수 없는 환경 — 링크 단언 생략'); }
    if (fs.existsSync(링크)) {
      assert.throws(() => 수집.답글출력경로확인(링크), /심볼릭 링크/);
      assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: path.join(d, '후보.json'), 답글출력: 링크, 마케팅폴더: d, 날짜: '2026-12-08' }), /심볼릭 링크/);
      assert.equal(fs.readFileSync(대상, 'utf8'), '{}');
    }
    const 폴더 = path.join(d, '폴더');
    fs.mkdirSync(폴더);
    assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: path.join(d, '후보.json'), 답글출력: 폴더, 마케팅폴더: d, 날짜: '2026-12-08' }), /디렉터리/);
    assert.equal(fs.existsSync(path.join(d, '후보.json')), false);
    // 정상 출력은 장부와 함께 바뀌고 임시 파일이 남지 않는다
    const 출력 = path.join(d, '답글.json');
    수집.수집하기({ 댓글들: [{ commentId: 'a', text: 'Хулан' }], 후보파일: path.join(d, '후보.json'), 답글출력: 출력, 마케팅폴더: d, 날짜: '2026-12-08' });
    assert.equal(JSON.parse(fs.readFileSync(출력, 'utf8')).답글.length, 1);
    assert.deepEqual(fs.readdirSync(d).filter((n) => n.includes('.tmp-')), []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD17 — 입력 · 후보파일 · 답글출력 · 답글기록 · 이력파일 중 둘이 같은 실경로면 멈춘다', () => {
  const d = 임시('gd17');
  try {
    const 입력 = path.join(d, '댓글.json');
    fs.writeFileSync(입력, JSON.stringify(['Хулан']));
    const 원 = fs.readFileSync(입력, 'utf8');
    assert.throws(() => 수집.수집하기({ 입력, 후보파일: 입력, 마케팅폴더: d, 날짜: '2026-12-08' }), /같은 파일/);
    assert.throws(() => 수집.수집하기({ 입력, 후보파일: path.join(d, '후보.json'), 답글출력: path.join(d, 'x', '..', '후보.json'), 마케팅폴더: d, 날짜: '2026-12-08' }), /같은 파일/);
    assert.throws(() => 수집.수집하기({ 입력, 후보파일: path.join(d, '후보.json'), 답글기록: path.join(d, '기록.json'), 이력파일: path.join(d, '기록.json'), 기록확정: true, 마케팅폴더: d, 날짜: '2026-12-08' }), /같은 파일/);
    assert.equal(fs.readFileSync(입력, 'utf8'), 원);
    assert.equal(fs.existsSync(path.join(d, '후보.json')), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD19 · CD3 · GB17 — --이력파일로 실행 사이 재시도에도 같은 commentId를 다시 세지 않는다(해시만 남김)', () => {
  const d = 임시('gd19');
  try {
    const 후보파일 = path.join(d, '후보.json');
    const 이력파일 = path.join(d, '이력.json');
    const 답글기록 = path.join(d, '답글기록.json');
    const 묶음 = [{ commentId: 'cid-001', text: 'Хулан' }, { commentId: 'cid-002', text: 'Номин' }, { commentId: 'cid-003', text: 'Путин' }];
    const a = 수집.수집하기({ 댓글들: 묶음, 후보파일, 답글기록, 기록확정: true, 이력파일, 마케팅폴더: d, 날짜: '2026-12-08' });
    assert.equal(a.답글수, 2);
    assert.equal(a.이전처리, 0);
    const 이력 = JSON.parse(fs.readFileSync(이력파일, 'utf8'));
    assert.equal(이력.schema, 수집.이력스키마);
    assert.deepEqual(이력.처리, ['cid-001', 'cid-002', 'cid-003'].map(수집.이력해시).sort());
    assert.doesNotMatch(fs.readFileSync(이력파일, 'utf8'), /cid-00/);
    // 같은 묶음을 다시 돌려도(재시도) 장부 · 답글기록이 늘지 않는다 — 새 댓글만 센다
    const b = 수집.수집하기({ 댓글들: [...묶음, { commentId: 'cid-004', text: 'Хулан' }], 후보파일, 답글기록, 기록확정: true, 이력파일, 마케팅폴더: d, 날짜: '2026-12-08' });
    assert.equal(b.이전처리, 3);
    assert.equal(b.답글수, 1);
    const 장부 = JSON.parse(fs.readFileSync(후보파일, 'utf8'));
    assert.deepEqual(장부.후보.map((x) => [x.이름, x.요청수]), [['Хулан', 2], ['Номин', 1]]);
    assert.deepEqual(JSON.parse(fs.readFileSync(답글기록, 'utf8')).날짜별건수, { '2026-12-08': 3 });
    // 이력파일 없이 돌리면 예전처럼 매번 센다(하위 호환)
    const c = 수집.수집하기({ 댓글들: 묶음, 후보파일, 마케팅폴더: d, 날짜: '2026-12-08' });
    assert.equal(c.답글수, 2);
    assert.equal('이전처리' in c, false);
    // 이력파일도 공개 저장소 안에는 두지 않고, 형식이 틀리면 덮어쓰지 않는다
    assert.throws(() => 수집.수집하기({ 댓글들: 묶음, 후보파일, 이력파일: path.join(저장소, 'docs', '이력.json'), 마케팅폴더: d }), /--이력파일은 공개 저장소/);
    fs.writeFileSync(이력파일, '{"schema":"x"}');
    assert.throws(() => 수집.수집하기({ 댓글들: 묶음, 후보파일, 이력파일, 마케팅폴더: d }), /이력파일 형식/);
    assert.equal(fs.readFileSync(이력파일, 'utf8'), '{"schema":"x"}');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD20 — commentId는 자르지 않고, 512자 초과 · 안전 정수 밖 숫자는 멈춘다', () => {
  const d = 임시('gd20');
  try {
    const 후보파일 = path.join(d, '후보.json');
    const 긴 = 'x'.repeat(512);
    // 앞 200자가 같은 두 ID는 서로 다른 댓글이다
    const r = 수집.수집하기({ 댓글들: [{ commentId: 긴, text: 'Хулан' }, { commentId: 긴.slice(0, 511) + 'y', text: 'Хулан' }], 후보파일, 마케팅폴더: d, 날짜: '2026-12-08' });
    assert.equal(r.중복댓글, 0);
    assert.equal(r.답글수, 2);
    assert.throws(() => 수집.수집하기({ 댓글들: [{ commentId: 'x'.repeat(513), text: 'Хулан' }], 후보파일, 마케팅폴더: d }), /512자/);
    assert.throws(() => 수집.수집하기({ 댓글들: [{ commentId: 2 ** 53, text: 'Хулан' }], 후보파일, 마케팅폴더: d }), /안전 정수/);
    assert.throws(() => 수집.수집하기({ 댓글들: [{ commentId: 1.5, text: 'Хулан' }], 후보파일, 마케팅폴더: d }), /안전 정수/);
    assert.equal(수집.수집하기({ 댓글들: [{ commentId: 42, text: 'Номин' }], 후보파일, 마케팅폴더: d, 날짜: '2026-12-08' }).답글수, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD21 — 링크 경로와 실제 경로는 같은 잠금 DB를 쓴다', (t) => {
  const d = 임시('gd21');
  try {
    const 실 = path.join(d, '실');
    fs.mkdirSync(실);
    const 링크 = path.join(d, '링크');
    try { fs.symlinkSync(실, 링크, 'junction'); } catch { t.skip('링크를 만들 수 없는 환경'); return; }
    assert.equal(수집.잠금경로(path.join(링크, '후보.json')), 수집.잠금경로(path.join(실, '후보.json')));
    assert.notEqual(수집.잠금경로(path.join(실, '후보.json')), 수집.잠금경로(path.join(실, '다른.json')));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD22 — 답글기록 날짜별건수에 0 이상 정수가 아닌 값이 있으면 덮어쓰지 않고 멈춘다', () => {
  const d = 임시('gd22');
  try {
    for (const 나쁜 of ['"3"', '-1', '1.5', 'null', 'true']) {
      const 답글기록 = path.join(d, '답글기록.json');
      const 원 = `{"날짜별건수":{"2026-12-01":${나쁜}}}`;
      fs.writeFileSync(답글기록, 원);
      assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: path.join(d, '후보.json'), 답글기록, 기록확정: true, 마케팅폴더: d, 날짜: '2026-12-08' }), /0 이상의 정수/, 나쁜);
      assert.equal(fs.readFileSync(답글기록, 'utf8'), 원);
      assert.equal(fs.existsSync(path.join(d, '후보.json')), false);
    }
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('GD23 · CD4 — --날짜는 실제 달력 날짜만 받는다', () => {
  for (const 날 of ['2026-02-30', '2026-13-01', '2026-00-10', '2025-02-29', '2026-1-01']) {
    assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: path.join(os.tmpdir(), 'never-written.json'), 날짜: 날 }), /달력 날짜/, 날);
  }
  assert.equal(수집.달력날짜인가('2028-02-29'), true);
  assert.equal(수집.달력날짜인가('2026-12-31'), true);
  const r = spawnSync(process.execPath, [도구, '수집', '--입력', path.join(os.tmpdir(), 'x.json'), '--날짜', '2026-02-30'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /달력 날짜/);
});

test('GD24 — 기존 후보에 요청을 더하면 한글 · 음절을 최신 정본 표기로 맞춘다', () => {
  const d = 임시('gd24');
  try {
    const 후보파일 = path.join(d, '후보.json');
    fs.writeFileSync(후보파일, JSON.stringify({ schema: 수집.장부스키마, 설명: 'x', 갱신: null, 후보: [{ 이름: 'Анужин', 한글: '아누징', 음절: ['아', '누', '징'], 요청수: 3, 첫요청일: '2026-12-01', 최근요청일: '2026-12-01', 제작됨: false }] }));
    수집.수집하기({ 댓글들: ['Анужин'], 후보파일, 마케팅폴더: d, 날짜: '2026-12-08' });
    const x = JSON.parse(fs.readFileSync(후보파일, 'utf8')).후보[0];
    assert.equal(x.한글, '아누진');
    assert.deepEqual(x.음절, ['아', '누', '진']);
    assert.equal(x.요청수, 4);
    assert.equal(x.첫요청일, '2026-12-01');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// ─────────────────────────────── 2026-12-08 이름게시물 모드 · 라틴 표기 보강 · 사전 확장 ───────────────────────────────
test('라틴→키릴 — vv → үү, 자음 사이 v → ү, 모음 곁 v → в, w → в, ii → ий, 겹모음 유지', () => {
  const 기대 = {
    Tvmennast: 'түмэннаст', Bilgvvntee: 'билгүүнтээ', Tselmvvnee: 'цэлмүүнээ', Setgeltuwshin: 'сэтгэлтувшин',
    suvd: 'сувд', davaa: 'даваа', tuvshin: 'тувшин', Agiimaa: 'агиймаа', Temuujin: 'тэмуужин', Oyuun: 'оюун', Zoloo: 'золоо', Erdenee: 'эрдэнээ',
  };
  for (const [라틴, 키릴] of Object.entries(기대)) assert.equal(이름.라틴을키릴로(라틴), 키릴, 라틴);
});

test('정본 사전 확장 — 새 이름 53종이 정확한 관례 표기로 나오고 기존 표기는 그대로다', () => {
  const 기대 = { 'Нандин-Эрдэнэ': '난딘에르데네', 'Хонгорзул': '홍고르줄', 'Одзаяа': '오드자야', 'Амарбат': '아마르바트', 'Энхлэн': '엥흘렌', 'Огторгуй': '오그토르고이', 'Сүндэръяа': '순데르야', 'Есөн-Эрдэнэ': '예순에르데네', 'Оюунтунгалаг': '오윤퉁갈락', 'Нарангэрэл': '나란게렐' };
  for (const [k, v] of Object.entries(기대)) {
    const r = 이름.변환하기(k);
    assert.equal(r.허용, true, k);
    assert.equal(r.한글, v, k);
    assert.equal(r.출처, '사전', k);
  }
  assert.ok(Object.keys(이름.정본사전).length >= 130);
  assert.equal(이름.정본사전['Анужин'], '아누진');
});

test('이름게시물:true — 라틴 단독 1어절 이름(이모지 · 하이픈 없는 복합 · 겹모음 차이)을 사전 · 규칙으로 바꾼다', () => {
  const 옵 = { 이름게시물: true };
  const 사전 = { 'Hongorzul ❤️❤️🔥': ['Хонгорзул', '홍고르줄'], Nandinerdene: ['Нандин-Эрдэнэ', '난딘에르데네'], Amarbat: ['Амарбат', '아마르바트'], Odzaya: ['Одзаяа', '오드자야'], Temuujin: ['Тэмүүжин', '테무진'] };
  for (const [글, [키릴, 한글]] of Object.entries(사전)) {
    const r = 이름.변환하기(글, 옵);
    assert.equal(r.허용, true, 글);
    assert.equal(r.이름, 키릴, 글);
    assert.equal(r.한글, 한글, 글);
    assert.equal(r.출처, '사전', 글);
    assert.deepEqual(이름.안전검사(글, 옵), { 허용: true, 사유: null }, 글);
  }
  assert.equal(이름.답글문구(이름.변환하기('Hongorzul ❤️❤️🔥', 옵)), 'Hongorzul → 홍고르줄 ✍️');
  const 규칙 = { Tvmennast: ['Түмэннаст', '투멘나스트'], Bilgvvntee: ['Билгүүнтээ', '빌군테'], Setgeltuwshin: ['Сэтгэлтувшин', '세트겔투브신'] };
  for (const [글, [키릴, 한글]] of Object.entries(규칙)) {
    const r = 이름.변환하기(글, 옵);
    assert.equal(r.허용, true, 글);
    assert.equal(r.이름, 키릴, 글);
    assert.equal(r.한글, 한글, 글);
    assert.equal(r.출처, '규칙', 글);
  }
});

test('이름 게시물에서 짧은 감사와 확인 대댓글은 이름으로 변환하지 않는다', () => {
  const 댓글 = [
    'bayrloo', 'bayarloo', 'bayrlo', 'bayarlo', 'bayrla', 'bayrlla', 'byarla', 'byarlaa', 'byrla', 'byrlaa', 'byrllaa', 'byrlalaa', 'byrloo',
    'za', 'zaa', 'oilgoloo', 'tegye', 'medlee', 'tnx', 'tq', 'ty', 'oki', 'okie',
    'Ок', 'Оке', 'Окей', 'За', 'Заа', 'Тэгье', 'Баярлалаа', 'Баярлаа', 'Баярлоо', 'Баярллоо', 'Баярлалоо',
  ];
  for (const 글 of 댓글) assert.equal(이름.변환하기(글, { 이름게시물: true }).허용, false, 글);
});

test('감사와 확인 대댓글을 걸러도 몽골 실명은 그대로 허용한다', () => {
  assert.equal(이름.변환하기('Баяр', { 이름게시물: false }).허용, true);
  for (const 글 of ['Баяр', 'Заяа', 'Оюун', 'Золбоо', 'Билэгт-Од', 'Bilegt-od', 'Ундак', 'Undak']) {
    assert.equal(이름.변환하기(글, { 이름게시물: true }).허용, true, 글);
  }
});

test('이름게시물:true — 영어 일반 낱말 · 감상어는 거절하고, 나머지 안전 검사도 그대로 건다', () => {
  const 옵 = { 이름게시물: true };
  for (const 글 of ['Nice', 'Thanks', 'Awesome', 'Hello', 'Cool', 'Queen', 'Bro', 'Fire 🔥', 'Mongolia']) {
    assert.equal(이름.변환하기(글, 옵).허용, false, 글);
    assert.equal(이름.안전검사(글, 옵).허용, false, 글);
  }
  assert.equal(이름.변환하기('Queen', 옵).사유, '영어 일반 낱말(이름 아님)');
  const 거절 = { Putin: '유명인 · 정치인', Chingiis: '유명인 · 정치인', Suka: '금지어 · 욕설', 'Hongorzul 99112233': '숫자 · 전화번호', '@hongorzul': '연락처 · 핸들 · 주소', 'Hongorzul Bat': '전체 이름(부칭 · 2어절 이상)', 'minii eej': '남의 이름', Bbbat: '이름 꼴 아님(같은 글자 되풀이)', Hj: '이름 꼴 아님(모음 없음)' };
  for (const [글, 사유] of Object.entries(거절)) assert.equal(이름.변환하기(글, 옵).사유, 사유, 글);
});

test('이름게시물:false(기본) — 같은 라틴 입력은 예전과 똑같이 판정한다', () => {
  const 예전 = {
    'Hongorzul ❤️❤️🔥': '이름 요청 아님(라틴 낱말 단독)', Nandinerdene: '이름 요청 아님(라틴 낱말 단독)', Temuujin: '이름 요청 아님(라틴 낱말 단독)',
    Tvmennast: '이름 요청 아님(라틴 낱말 단독)', Bilgvvntee: '이름 요청 아님(라틴 낱말 단독)', Setgeltuwshin: '이름 요청 아님(라틴 낱말 단독)',
    Amarbat: '이름 요청 아님(라틴 낱말 단독)', Odzaya: '이름 요청 아님(라틴 낱말 단독)',
    Nice: '일반 감상 댓글', Thanks: '일반 감상 댓글', Awesome: '일반 감상 댓글', Hello: '일반 감상 댓글', Cool: '일반 감상 댓글',
  };
  for (const [글, 사유] of Object.entries(예전)) {
    for (const r of [이름.변환하기(글), 이름.변환하기(글, {}), 이름.변환하기(글, { 이름게시물: false })]) assert.deepEqual(r, { 허용: false, 사유 }, 글);
    assert.deepEqual(이름.안전검사(글), { 허용: false, 사유 }, 글);
  }
  // 확장 전 사전 이름(Anujin · suvd · Davaa)은 기본 모드에서도 예전처럼 받는다
  assert.equal(이름.변환하기('Anujin').한글, '아누진');
  assert.equal(이름.변환하기('suvd').한글, '수브드');
  assert.equal(이름.변환하기('Davaa').한글, '다바');
  // R4-GE8: Aww / Cooll 감탄어 차단
  for (const 글 of ['Aww ❤️', 'Cooll!', 'Gooood!']) assert.equal(이름.변환하기(글, { 이름게시물: true }).허용, false, 글);
});

test('GB8 — 이름게시물 모드의 라틴 이름은 원문 1어절일 때만, 여러 어절 감상 · 라틴 몽골어 감상어는 이름이 아니다', () => {
  const 옵 = { 이름게시물: true };
  for (const 글 of ['I love this tutorial!', 'This is a great example', 'Very nice tutorial', 'Goy bichleg shuu', 'Hehe kaka', 'Mundag zuger', 'Saihan baina', 'Hairtai', 'tutorial', 'Goyo', 'test', 'Amjilt'])
    assert.equal(이름.변환하기(글, 옵)?.허용 === true, false, 글);
  for (const 글 of ['Hongorzul ❤️❤️🔥', 'Nandin-Erdene', 'Amarbat']) assert.equal(이름.변환하기(글, 옵)?.허용, true, 글);
  // 신호어가 있으면 여러 어절이어도 받는다
  assert.equal(이름.변환하기('my name is Amarbat', 옵)?.허용, true);
  for (const w of ['goy', 'bayarlalaa', 'hairtai', 'tutorial', 'example', 'comment', 'reply', 'post', 'kaka']) assert.ok(이름.영어비이름.has(w), w);
});

test('GC9 — 이름게시물 모드: 축하 · 감탄 영어 낱말은 거절하고, 정본 사전의 모든 몽골 라틴 이름은 그대로 받는다', () => {
  const 옵 = { 이름게시물: true };
  for (const w of ['Congrats!', 'Congratulations!', 'Bravo!', 'Respect!', 'Brilliant!', 'Fighting!', 'Cheers', 'Legend', 'Daebak', 'Gorgeous ❤️', 'Stunning']) {
    const r = 이름.변환하기(w, 옵);
    assert.equal(r.허용, false, w);
    assert.equal(r.사유, '영어 일반 낱말(이름 아님)', w);
  }
  // 정본 사전(기본 + 확장) 키릴 이름을 SNS 라틴 표기로 옮겨 이름게시물 모드에 넣는다 — 하나도 영어 꼴로 오탐되면 안 된다
  const 표 = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ө: 'o', ү: 'u' };
  const 라틴표기 = (k) => k.split('-').map((p) => { const s = [...p.toLowerCase()].map((c) => 표[c] ?? c).join(''); return s[0].toUpperCase() + s.slice(1); }).join('-');
  const 키들 = Object.keys(이름.정본사전);
  assert.ok(키들.length >= 130);
  for (const k of 키들) {
    const l = 라틴표기(k);
    const r = 이름.변환하기(l, 옵);
    assert.equal(r.허용, true, `${k} → ${l}: ${r.사유}`);
  }
  // 몽골어 kh · ts · ch · sh · tv 머리는 건드리지 않는다
  for (const w of ['Khulan', 'Tsetseg', 'Chinguun', 'Shinebayar', 'Tvmen', 'Hongorzul']) assert.equal(이름.변환하기(w, 옵).허용, true, w);
});

test('GC10 — 기본 모드: 확장사전 일치(Огторгуй)는 키릴 2어절 감상 문장 차단을 풀지 못한다', () => {
  const 감상 = 이름.변환하기('Огторгуй гоё байна', { 이름게시물: false });
  assert.equal(감상.허용, false);
  assert.equal(감상.사유, '일반 감상 댓글');
  assert.equal(이름.변환하기('Миний нэр Огторгуй', { 이름게시물: false }).한글, '오그토르고이');
  assert.equal(이름.변환하기('Огторгуй', { 이름게시물: false }).한글, '오그토르고이');
});

test('GC11 — 「minii ner Saikhan」은 두 모드 모두 사이한, 신호 없는 「Saikhan!」은 이름게시물 모드에서 거절', () => {
  for (const 이름게시물 of [false, true]) {
    const r = 이름.변환하기('minii ner Saikhan', { 이름게시물 });
    assert.equal(r.허용, true, String(이름게시물));
    assert.equal(r.한글, '사이한', String(이름게시물));
  }
  assert.equal(이름.변환하기('Saikhan!', { 이름게시물: true }).허용, false);
});

test('GD1 — 이름게시물 모드: 신호어 없는 여러 어절 감상 문장은 사전 이름이 있어도 거절(라틴 · 키릴)', () => {
  const 옵 = { 이름게시물: true };
  for (const 글 of ['I love Hongorzul ❤️', 'Огторгуй гоё байна']) {
    const r = 이름.변환하기(글, 옵);
    assert.equal(r.허용, false, 글);
  }
  assert.equal(이름.변환하기('Огторгуй гоё байна', 옵).사유, '일반 감상 댓글');
  for (const [글, 한글] of [['Hongorzul ❤️', '홍고르줄'], ['Minii ner Hongorzul', '홍고르줄'], ['Миний нэр Огторгуй', '오그토르고이'], ['Огторгуй', '오그토르고이']]) {
    const r = 이름.변환하기(글, 옵);
    assert.equal(r.허용, true, 글);
    assert.equal(r.한글, 한글, 글);
  }
});

test('GD2 — 이름게시물 모드: 라틴 자판 몽골어 감상어(키릴로 옮기면 감상말)는 이름이 아니다', () => {
  const 옵 = { 이름게시물: true };
  for (const 글 of ['Taalagdlaa!', 'Gaihaltai!', 'Bayrlalaa!', 'Amjilttai!', 'Uneheer!', 'Durtai'])
    assert.equal(이름.변환하기(글, 옵).허용, false, 글);
  for (const w of ['taalagdlaa', 'gaihaltai', 'bayrlalaa', 'uneheer', 'durtai', 'bolloo']) assert.ok(이름.영어비이름.has(w), w);
  // 영어비이름 목록에 없어도 키릴 변환 꼴로 잡는다(Amjilttai → Амжилттай)
  assert.equal(이름.영어비이름.has('amjilttai'), false);
  assert.equal(이름.변환하기('Amjilttai!', 옵).사유, '일반 감상 댓글');
});

test('GD3 — 자음 사이 v를 ү 모음으로 보는 라틴 이름(Svkh)도 모음 있는 이름으로 받는다', () => {
  for (const [글, 옵] of [['Svkh', { 이름게시물: true }], ['minii ner Svkh', {}], ['minii ner Svkh', { 이름게시물: true }]]) {
    const r = 이름.변환하기(글, 옵);
    assert.equal(r.허용, true, 글);
    assert.equal(r.이름, 'Сүх', 글);
    assert.equal(r.한글, '수흐', 글);
  }
  // 자음만 있는 글자 묶음은 여전히 모음 없음
  assert.equal(이름.변환하기('minii ner Bcdfg').사유, '이름 꼴 아님(모음 없음)');
});

test('--언어 생략(mn)으로 다른 나라 장부(손글씨이름_후보_vi.json)를 부르면 수집 · 다음후보 모두 언어 불일치로 멈추고, 언어 칸 없는 옛 mn 장부는 그대로 읽는다(2026-12-09 Fable 검토 P1-2)', () => {
  const d = 임시('langguard');
  try {
    const 마케팅 = path.join(d, '마케팅');
    fs.mkdirSync(마케팅);
    const vi장부 = path.join(d, '손글씨이름_후보_vi.json');
    const 원본 = JSON.stringify({ schema: 수집.장부스키마, 언어: 'vi', 갱신: null, 후보: [{ 이름: 'Linh', 한글: '린', 음절: ['린'], 요청수: 2, 처음: '2026-12-08', 마지막: '2026-12-08', 제작됨: false }] }, null, 2);
    fs.writeFileSync(vi장부, 원본);
    assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일: vi장부, 마케팅폴더: 마케팅, 날짜: '2026-12-09' }), /언어가 vi인데 mn/);
    assert.throws(() => 수집.다음후보({ 수: 3, 후보파일: vi장부, 마케팅폴더: 마케팅 }), /언어가 vi인데 mn/);
    assert.equal(fs.readFileSync(vi장부, 'utf8'), 원본, '베트남어 장부에 몽골 이름이 섞여 덮어쓰이지 않는다');
    const CLI = spawnSync(process.execPath, [도구, '다음후보', '--후보파일', vi장부, '--마케팅폴더', 마케팅], { encoding: 'utf8' });
    assert.notEqual(CLI.status, 0, 'CLI도 언어 생략(mn)이면 vi 장부를 읽지 않는다');
    // 언어 칸이 없는 옛 mn 장부는 mn으로 읽힌다
    const 옛장부 = path.join(d, '손글씨이름_후보.json');
    fs.writeFileSync(옛장부, JSON.stringify({ schema: 수집.장부스키마, 갱신: null, 후보: [] }));
    수집.수집하기({ 댓글들: ['Хулан'], 후보파일: 옛장부, 마케팅폴더: 마케팅, 날짜: '2026-12-09' });
    assert.deepEqual(수집.다음후보({ 수: 3, 후보파일: 옛장부, 마케팅폴더: 마케팅 }).map((x) => x.이름), ['Хулан']);
    assert.equal(수집.장부읽기(옛장부, 'mn').언어, undefined, '옛 장부에 언어 칸을 새로 박지 않는다');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('폴더언어 — 날짜 바로 앞 조각을 먼저 보고, 이름 조각의 로마자(Vi · En · Us)를 언어로 오판하지 않는다(2026-12-09 Fable 검토 P3)', () => {
  assert.equal(수집.폴더언어('LAB_손글씨이름_Vi_mn_20261216'), 'mn');
  assert.equal(수집.폴더언어('LAB_손글씨이름_En_vi_20261216'), 'vi');
  assert.equal(수집.폴더언어('LAB_손글씨이름_린_vi_20261216'), 'vi');
  assert.equal(수집.폴더언어('LAB_손글씨이름_아누진_mn_20261209'), 'mn');
  assert.equal(수집.폴더언어('LAB_몽골이름한글2_mn_20261207'), 'mn');
  assert.equal(수집.폴더언어('LAB_손글씨이름_20261210_en'), 'en', '옛 날짜 뒤 언어 꼴');
  assert.equal(수집.폴더언어('LAB_손글씨이름_mn_20261215b'), 'mn');
  assert.equal(수집.폴더언어('LAB_참여그래픽_pt-BR_20261215'), 'pt-BR');
  assert.equal(수집.폴더언어('LAB_손글씨이름_Us_ja'), 'ja', '날짜가 없으면 마지막 조각부터');
  assert.equal(수집.폴더언어('LAB_몽골이름한글_20261027'), null);
});

test('GE2 — 후보 장부 항목이 손상(요청수 「1,234」 · 빈 이름 · 한글 아님)이면 장부읽기가 멈춘다', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ge2-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 파일 = path.join(d, 'q.json');
  const 쓰기 = (후보) => fs.writeFileSync(파일, JSON.stringify({ schema: 수집.장부스키마, 갱신: null, 후보 }));
  const 좋은 = { 이름: 'Анужин', 한글: '아누진', 음절: ['아', '누', '진'], 요청수: 3, 첫요청일: null, 최근요청일: null, 제작됨: false };
  쓰기([좋은]);
  assert.equal(수집.장부읽기(파일, 'mn').후보.length, 1);
  for (const 나쁜 of [{ 요청수: '1,234' }, { 요청수: 1.5 }, { 요청수: -1 }, { 이름: '  ' }, { 한글: 3 }]) {
    쓰기([좋은, { ...좋은, ...나쁜 }]);
    assert.throws(() => 수집.장부읽기(파일, 'mn'), /1번 항목이 손상/, JSON.stringify(나쁜));
  }
  const 전 = fs.readFileSync(파일, 'utf8');
  assert.throws(() => 수집.수집하기({ 입력: [{ text: 'Миний нэр Болд', commentId: 'c1' }], 후보파일: 파일, 마케팅폴더: d, 날짜: '2026-12-09' }));
  assert.equal(fs.readFileSync(파일, 'utf8'), 전, '손상된 장부를 덮어쓰지 않는다');
});

test('GE3 — 처리 이력 해시: mn은 예전 그대로, 다른 언어는 언어로 나눈다', () => {
  const crypto = require('node:crypto');
  const 옛 = crypto.createHash('sha256').update('c-123').digest('hex').slice(0, 16);
  assert.equal(수집.이력해시('c-123'), 옛);
  assert.equal(수집.이력해시('c-123', 'mn'), 옛);
  // GF7: 다른 언어는 「lang:<언어>\0<id>」 — mn의 「ja:c-123」과 ja의 「c-123」이 겹치지 않는다
  assert.equal(수집.이력해시('c-123', 'ja'), crypto.createHash('sha256').update('lang:ja\0c-123').digest('hex').slice(0, 16));
  assert.notEqual(수집.이력해시('c-123', 'ja'), 옛, 'mn으로 거절된 댓글을 ja로 다시 셀 수 있다');
  assert.notEqual(수집.이력해시('ja:c-123', 'mn'), 수집.이력해시('c-123', 'ja'), 'GF7 — mn의 「ja:123」과 ja의 「123」 충돌 없음');
  assert.notEqual(수집.이력해시('ja:c-123'), 수집.이력해시('c-123', 'ja'));
});

test('GE5 — 날짜 뒤에 적은 언어가 날짜 앞 이름 조각보다 먼저다', () => {
  assert.equal(수집.폴더언어('LAB_손글씨이름_Vi_20261210_en'), 'en');
  assert.equal(수집.폴더언어('LAB_손글씨이름_린_vi_20261216'), 'vi', '날짜 뒤에 언어가 없으면 날짜 앞 조각');
});

// ─────────────── Worker 5B — GF2 · GF3 · GF4 · GF5 · GF6 · F1 · F2 ───────────────
const 시험장부 = (후보, 더 = {}) => ({ schema: 수집.장부스키마, 언어: 'en', 설명: '시험', 갱신: '2026-12-08', 후보, ...더 });
const 시험항목 = (이름, 한글, 더 = {}) => ({ 이름, 한글, 음절: Array.from(한글), 요청수: 1, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false, ...더 });

test('GF3 · GF4 · GF5 — 같은 이름 두 줄 · 제작됨 "false" 글자 · 깨진 반영이력 장부는 덮어쓰지 않고 멈춘다', () => {
  const d = 임시('gf345');
  const 파일 = path.join(d, '손글씨이름_후보_en.json');
  const 막힘 = (장부, 꼴) => {
    fs.writeFileSync(파일, JSON.stringify(장부));
    const 전 = fs.readFileSync(파일, 'utf8');
    assert.throws(() => 수집.장부읽기(파일, 'en'), 꼴);
    assert.throws(() => 수집.수집하기({ 댓글들: ['Emma'], 언어: 'en', 이름게시물: true, 후보파일: 파일, 마케팅폴더: d, 날짜: '2026-12-09' }), 꼴);
    assert.equal(fs.readFileSync(파일, 'utf8'), 전, '장부 바이트 그대로');
  };
  // GF3: 정규화 이름이 같은 두 줄(대소문자 · 앞뒤 공백 차이 포함)
  막힘(시험장부([시험항목('Emma', '엠마'), 시험항목('Emma', '엠마')]), /같은 이름/);
  막힘(시험장부([시험항목('Emma', '엠마'), 시험항목(' emma', '엠마')]), /같은 이름|손상/); // 2026-12-10 GG1: 앞뒤 빈칸 이름은 손상으로 먼저 걸린다
  막힘(시험장부([시험항목('Emma', '엠마'), 시험항목('emma', '엠마')]), /같은 이름/);
  // GF4: 제작됨은 참거짓 값만(「"false"」 글자 · 빠짐 거절)
  막힘(시험장부([시험항목('Emma', '엠마', { 제작됨: 'false' })]), /손상/);
  막힘(시험장부([{ 이름: 'Emma', 한글: '엠마', 요청수: 1 }]), /손상/);
  // GF5: 반영이력이 배열이 아니거나 16-hex 아닌 원소가 하나라도 있으면 빈 배열로 버리지 않고 멈춘다
  막힘(시험장부([시험항목('Emma', '엠마')], { 반영이력: 'aaaaaaaaaaaaaaaa' }), /반영이력/);
  막힘(시험장부([시험항목('Emma', '엠마')], { 반영이력: ['aaaaaaaaaaaaaaaa', 42] }), /반영이력/);
  막힘(시험장부([시험항목('Emma', '엠마')], { 반영이력: ['AAAAAAAAAAAAAAAA'] }), /반영이력/);
  // 멀쩡한 장부(반영이력 없음 · 16-hex 배열)는 그대로 읽는다
  assert.equal(수집.장부손상(시험장부([시험항목('Emma', '엠마'), 시험항목('Liam', '리암')]), 'en'), null);
  assert.equal(수집.장부손상(시험장부([시험항목('Emma', '엠마')], { 반영이력: ['aaaaaaaaaaaaaaaa'] }), 'en'), null);
  // 운영 장부 6종은 모두 멀쩡하다(새 검사가 실제 장부를 막지 않는다)
  for (const l of ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']) {
    const j = JSON.parse(fs.readFileSync(수집.기본후보파일경로(l), 'utf8'));
    assert.equal(수집.장부손상(j, l), null, `${l} 운영 장부`);
  }
});

test('GF2 — 수락키반영: 변환을 통과한 댓글 키만 반영이력에 적고, 거절된 키는 적지 않아 정정 재전송을 다시 받는다', () => {
  const d = 임시('gf2');
  const 파일 = path.join(d, '손글씨이름_후보_en.json');
  fs.writeFileSync(파일, JSON.stringify(시험장부([])));
  const 받음 = 'a1a1a1a1a1a1a1a1', 거절 = 'b2b2b2b2b2b2b2b2';
  const r = 수집.수집하기({ 댓글들: [{ text: 'Emma', commentId: 받음 }, { text: 'fuck you', commentId: 거절 }], 언어: 'en', 이름게시물: true, 후보파일: 파일, 마케팅폴더: d, 날짜: '2026-12-09', 수락키반영: true });
  assert.equal(r.답글수, 1);
  assert.deepEqual(r.수락키, [받음]);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')).반영이력, [받음], '거절된 키는 반영이력에 없다');
  // 같은 키로 고쳐 다시 보내면 받아들인다
  const r2 = 수집.수집하기({ 댓글들: [{ text: 'Liam', commentId: 거절 }], 언어: 'en', 이름게시물: true, 후보파일: 파일, 마케팅폴더: d, 날짜: '2026-12-09', 수락키반영: true });
  assert.equal(r2.답글수, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')).반영이력, [받음, 거절]);
  // 수락키반영을 주지 않으면 결과에 키 목록을 싣지 않는다(예전 결과 꼴 그대로)
  const r3 = 수집.수집하기({ 댓글들: ['Noah'], 언어: 'en', 이름게시물: true, 후보파일: 파일, 마케팅폴더: d, 날짜: '2026-12-09' });
  assert.equal(r3.수락키, undefined);
});

test('GF6 · F2 — 기획.md의 이름 속 아포스트로피 · 오키나(D’Angelo · Ulugʻbek · Oʻtkir)를 가운데에서 자르지 않는다', () => {
  const d = 임시('gf6');
  const 편 = (이름, 언어, 글) => { const p = path.join(d, `LAB_손글씨이름_${이름}_${언어}_20261216`); fs.mkdirSync(p); fs.writeFileSync(path.join(p, '기획.md'), 글); };
  편('디안젤로', 'en', '# 편\n\n- 이름: D’Angelo → 디안젤로\n');
  편('울루그벡', 'uz', '이름 Ulugʻbek → 울루그벡\n');
  편('오트키르', 'uz', '이름 Oʻtkir (오트키르) → 오트키르\n');
  const en = [...수집.제작된이름들(d, 'en')];
  assert.equal(en.length, 1);
  assert.match(en[0], /^D['’]Angelo$/, '「Angelo」만 뽑지 않는다');
  const uz = [...수집.제작된이름들(d, 'uz')];
  assert.equal(uz.length, 2);
  assert.ok(uz.some((n) => /^Ulug['’ʻʼ]bek$/.test(n)), `Ulugʻbek 통째: ${uz}`);
  assert.ok(uz.some((n) => /^O['’ʻʼ]tkir$/.test(n)), `Oʻtkir 통째: ${uz}`);
  assert.ok(!uz.includes('bek') && !uz.includes('tkir'));
});

test('F1 — CLI 「변환 <이름>」은 이름 게시물 모드가 기본이고, 수집은 --이름게시물을 받는다', () => {
  assert.equal(이름.변환하기('Hongorzul').허용, false, '기본 모드는 라틴 단독 낱말을 받지 않는다(전제)');
  const r = spawnSync(process.execPath, [도구, '변환', 'Hongorzul', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).한글, '홍고르줄');
  assert.equal(수집.인자읽기(['수집', '--이름게시물']).이름게시물, true);
  assert.equal(수집.인자읽기(['수집']).이름게시물, undefined);
  const d = 임시('f1');
  const 입력 = path.join(d, '입력.json');
  fs.writeFileSync(입력, JSON.stringify([{ text: 'Hongorzul', commentId: 'c-1' }]));
  const 장부 = (n) => path.join(d, `후보${n}.json`);
  const 돌림 = (n, 더) => spawnSync(process.execPath, [도구, '수집', '--입력', 입력, '--후보파일', 장부(n), '--마케팅폴더', d, '--날짜', '2026-12-09', '--json', ...더], { encoding: 'utf8' });
  const 없이 = 돌림(1, []);
  assert.equal(없이.status, 0, 없이.stderr);
  assert.equal(JSON.parse(없이.stdout).답글수, 0, '--이름게시물 없으면 예전 그대로');
  const 있게 = 돌림(2, ['--이름게시물']);
  assert.equal(있게.status, 0, 있게.stderr);
  assert.equal(JSON.parse(있게.stdout).답글수, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(장부(2), 'utf8')).후보.map((x) => x.한글), ['홍고르줄']);
});

test('비이름, 동사 활용, 자판 난타와 약어를 거르고 명시적 쓰기 요청과 사전 이름은 보존한다', () => {
  const 거절 = [
    'Тиймээ', 'өвс', 'Бичлэг оруулаад өгөөч гуйж байна 😢', 'Яаж', 'App', 'Taiwan', 'Hvselt', 'Asfbbchcfhdfe', 'Чекист', 'Batman', 'ECY',
    'тиймэ', 'яаж', 'яагаад', 'хаана', 'хүмүүс', 'хүн', 'үгүй', 'өдөр', 'хүсэлт', 'ойлголоо', 'мэдэхгүй', 'хоол', 'цаг',
    'оруулаад', 'сурмаар', 'бичээч', 'явмаар', 'хэлээрэй', 'Undrahkstesteg', 'USA', 'ABC', 'Huselt', 'Khuselt', 'Tiimee', 'yaaj',
    'Japan', 'China', 'Russia', 'America', 'Mongol', 'Superman', 'Spiderman', 'Ironman', 'hezee', 'haana', 'ovs', 'Chekist',
  ];
  for (const 이름게시물 of [false, true]) {
    const opts = { 이름게시물 };
    for (const 글 of 거절) assert.equal(이름.변환하기(글, opts).허용, false, 글);
    for (const 글 of ['Анужин бичиж өгөөч', 'Миний нэр Анужин, солонгосоор бичээд өгөөч', 'Анужин бичээд өгөөч']) {
      assert.equal(이름.변환하기(글, opts).한글, '아누진', 글);
    }
    for (const k of Object.keys(이름.정본사전)) assert.equal(이름.변환하기(k, opts).허용, true, k);
  }
  for (const 글 of ['Enkhchimeg', 'Munkhbold', 'Anxchimeg', 'Anhnym']) assert.ok(이름.변환하기(글, { 이름게시물: true }).허용, 글);
});

test('이름 게시물에서 x와 자음 사이 y를 읽고 기존 모음 뒤 y는 유지한다', () => {
  const 기대 = {
    Xulan: '훌란', Xvslen: '후슬렌', Anxchimeg: '앙흐치메그', monxsvld: '몽흐술드', Munxsoyl: '뭉흐소일', Monxsaruul: '몽흐사룰',
    Mygmar: '먀그마르', Mygmartsetseg: '먀그마르체체그', Mygmarsuren: '먀그마르수렌', Bymba: '뱜바', Bymbadorj: '뱜바도르지',
    Bymbasvren: '뱜바수렌', Anhnym: '앙흐냠', Baljinnym: '발진냠', Nymsvren: '냠수렌', Purewnym: '푸레브냠',
  };
  for (const [글, 한글] of Object.entries(기대)) assert.equal(이름.변환하기(글, { 이름게시물: true }).한글, 한글, 글);
  for (const [글, 키릴] of Object.entries({ Ym: 'ям', Bayar: 'баяр', Oyuna: 'оюна', Baysgalan: 'байсгалан', Soyol: 'соёл' })) {
    assert.equal(이름.라틴을키릴로(글), 키릴, 글);
  }
});

test('짧은 일반어 тул과 이름 Туул을 구분하고 자기소개에서는 이름을 살린다', () => {
  for (const 글 of ['Туул', 'Tuul']) {
    const r = 이름.변환하기(글, { 이름게시물: true });
    assert.deepEqual([r.한글, r.출처], ['툴', '사전'], 글);
  }
  assert.equal(이름.변환하기('Миний нэр Туул').한글, '툴');
  assert.equal(이름.변환하기('Миний нэр Тул').한글, '툴');
  for (const 글 of ['тул', 'Tul', 'Тиймээ', 'өвс', 'Яаж']) assert.equal(이름.변환하기(글, { 이름게시물: true }).허용, false, 글);
});

test('정본을 우선하고 알려진 합성 이름의 경계와 дарь, лх 표기를 지킨다', () => {
  const 기대 = {
    'Aminerdene Аминэрдэнэ': '아민에르데네', 'Ariunerdene Ариунэрдэнэ': '아리운에르데네', 'Oyunerdene Оюунэрдэнэ': '오윤에르데네',
    'Enkhujin Энхүжин': '엥흐우진', 'Monkhujin Munkhujin Мөнхүжин': '뭉흐우진', 'Bat-Erdene Baterdene': '바트에르데네',
    'Анужин': '아누진', 'Намуундарь': '나문다리', 'Ариундарь': '아리운다리', 'Оюундарь': '오윤다리', 'Энхдарь': '엥흐다리', 'Анударь': '아누다리',
    'Бүжинлхам': '부진르함', 'Янжинлхам': '얀진르함', 'Гүнжилхам': '군지르함', 'Мичидлхам': '미치드르함', 'Лхагва': '르하그바',
    'Гэрэлхүү': '게렐후', 'Золхүү': '졸후', 'Жаргалхүү': '자르갈후',
  };
  for (const [표기, 한글] of Object.entries(기대)) {
    for (const 글 of 표기.split(' ')) assert.equal(이름.변환하기(글, { 이름게시물: true }).한글, 한글, 글);
  }
  assert.equal(이름.변환하기('Анужин').출처, '사전');
  assert.equal(이름.변환하기('Оюун-Эрдэнэ').사유, '유명인 · 정치인');
  assert.equal(이름.규칙변환('Бүжинлхам').join(''), '부진르함');
  assert.equal(이름.규칙변환('Анударь').join(''), '아누다리');
});

test('한국 이름 조합만 제외하고 성처럼 시작하는 몽골 인명은 허용한다', () => {
  for (const 글 of ['최고다!', '신기해!', '이쁘다❤️', '조아요', '강추요', '오 대박!', '안 돼요', '한 번만', '오치르', '홍고르', '한가이', '이데르']) {
    assert.equal(이름.한국이름인가(글), false, 글);
  }
  for (const 글 of ['김지안', '이 유나', '최유진!', '홍채윤']) assert.equal(이름.한국이름인가(글), true, 글);
  for (const 이름게시물 of [false, true]) {
    for (const 글 of ['Чойжиан', 'ЧойЖиан', 'Паксөюүн', 'Чойсуа', 'Исүа', 'Июна', 'Хансүа', 'Ижуй', 'Кимжихо', 'Hayeoni', 'Чой Южин',
      'hayeon', 'kimjiho', 'choijian', 'parkseoyoon', 'parkseoyun', 'choisua', 'leeyuna', 'hansua', 'hanminjae', 'Кимжихо бичиж өгөөч']) {
      assert.deepEqual(이름.변환하기(글, { 이름게시물 }), { 허용: false, 사유: '한국 이름(몽골 이름 변환 제외)' }, 글);
    }
    for (const 글 of ['Чойжил', 'Чойням', 'Чойжамц', 'Хангай', 'Ханхүү', 'Идэр', 'Ирмүүн', 'Ивээл', 'Солонго', 'Сондор']) {
      assert.equal(이름.변환하기(글, { 이름게시물 }).허용, true, 글);
    }
  }
});

test('글자 사이의 장식은 이름 하나만 연결하고 두 이름, 주소, 숫자는 거절한다', () => {
  for (const [글, 한글] of [['Энх~лэн', '엥흘렌'], ['Энх～лэн', '엥흘렌'], ['Ану~жин', '아누진'], ['Ану〜жин', '아누진'],
    ['Бат·Эрдэнэ', '바트에르데네'], ['Баи\u0306~гал', '바이갈'], ['~Анужин~', '아누진']]) {
    for (const 이름게시물 of [true, false]) {
      const result = 이름.변환하기(글, { 이름게시물 });
      assert.equal(result.허용, true, 글);
      assert.equal(result.한글, 한글, 글);
    }
  }
  for (const 기호 of '·•‧・∙') assert.equal(이름.정규화('Энх' + 기호 + 'лэн'), 'Энх-лэн');
  for (const 기호 of '~～〜·•‧・∙') {
    for (const [앞, 뒤] of [['Болд', 'Сараа'], ['Болд', 'Бат'], ['гоё', 'шүү'], ['Баярлалаа', 'шүү']]) {
      const 글 = 앞 + 기호 + 뒤;
      assert.equal(이름.정규화(글), 앞 + ' ' + 뒤);
      for (const 이름게시물 of [true, false]) assert.equal(이름.변환하기(글, { 이름게시물 }).허용, false, 글);
    }
  }
  for (const 글 of ['https://example.com/foo~bar', 'Ану~жин123']) assert.equal(이름.변환하기(글, { 이름게시물: true }).허용, false);
});
