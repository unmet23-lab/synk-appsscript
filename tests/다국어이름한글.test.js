'use strict';
// 다국어 이름 → 한글(tools/lib/다국어이름한글.js)과 언어별 손글씨이름 후보 장부(tools/손글씨이름수집.js --언어) 시험.
// 댓글은 모두 지어낸 글이다(실제 댓글 · 작성자 정보 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const L = require('../tools/lib/다국어이름한글.js');
const 몽골 = require('../tools/lib/몽골이름한글.js');
const 수집 = require('../tools/손글씨이름수집.js');

const 저장소 = path.resolve(__dirname, '..');
const 임시 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-multiname-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 바꿈 = (글, 언어, 이름게시물 = false) => L.변환하기(글, { 언어, 이름게시물 });

test('지원 언어 6개 — mn은 몽골이름한글.js에 그대로 맡기고 언어만 붙인다', () => {
  assert.deepEqual(L.지원언어, ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']);
  assert.deepEqual(Object.keys(L.정본사전).sort(), ['en', 'ja', 'pt-BR', 'uz', 'vi']);
  for (const 글 of ['Анужин', 'Миний нэр Хулан', 'Bat', 'Чингис хаан']) {
    assert.deepEqual(L.변환하기(글, { 언어: 'mn' }), { ...몽골.변환하기(글), 언어: 'mn' }, 글);
  }
  assert.deepEqual(L.변환하기('Анужин'), { ...몽골.변환하기('Анужин'), 언어: 'mn' }, '언어 생략은 mn');
});

test('언어별 사전 — 대표 이름이 정해진 한글로 나오고 음절이 한글과 맞는다', () => {
  const 기대 = {
    vi: { Linh: '린', 'Thảo': '타오' },
    ja: { 'さくら': '사쿠라', Haruto: '하루토', 'ゆい': '유이' },
    uz: { Dilnoza: '딜노자' },
    'pt-BR': { 'João': '주앙', Ana: '아나', Thiago: '치아구' },
    en: { Emma: '엠마', Michael: '마이클', Olivia: '올리비아' },
  };
  for (const [언어, 표] of Object.entries(기대)) {
    assert.ok(Object.keys(L.정본사전[언어]).length >= 40, `${언어} 사전 40종 이상`);
    for (const [글, 한글] of Object.entries(표)) {
      const r = 바꿈(글, 언어, true);
      assert.equal(r.허용, true, `${언어} ${글}`);
      assert.equal(r.언어, 언어);
      assert.equal(r.한글, 한글, `${언어} ${글}`);
      assert.equal(r.출처, '사전');
      assert.equal(r.음절.join(''), r.한글);
    }
  }
});

test('신호어가 있는 댓글은 이름만 뽑고, 사전 밖 이름도 이름 게시물에서는 규칙으로 바꾼다', () => {
  assert.equal(바꿈('tên em là Linh', 'vi').한글, '린');
  assert.equal(바꿈('Tên mình là Thảo', 'vi').한글, '타오');
  assert.equal(바꿈('私の名前はさくらです', 'ja').한글, '사쿠라');
  assert.equal(바꿈('ゆいです', 'ja').한글, '유이');
  assert.equal(바꿈('Mening ismim Dilnoza', 'uz').한글, '딜노자');
  assert.equal(바꿈('Meu nome é Ana', 'pt-BR').한글, '아나');
  assert.equal(바꿈('my name is Emma', 'en').한글, '엠마');
  // 2026-12-10 F1: write만 있는 글은 이름 게시물에서만 신호다(일반 게시물은 명시 이름 낱말 · 자기소개가 있어야 한다)
  assert.equal(바꿈('Write Olivia please', 'en', true).한글, '올리비아');
  assert.equal(바꿈('Write Olivia please', 'en').허용, false);
  for (const [글, 언어] of [['Kaname', 'ja'], ['Шахноза', 'uz'], ['Brayden', 'en'], ['Nguyễn', 'vi']]) {
    const r = 바꿈(글, 언어, true);
    assert.equal(r.허용, true, 글);
    assert.equal(r.출처, '규칙', 글);
    assert.match(r.한글, /^[가-힣]+$/, 글);
  }
  assert.equal(바꿈('Kaname', 'ja', true).한글, '카나메', '로마자 이름의 name 글자를 채움말로 자르지 않는다');
});

test('안전 필터 — 비이름 · 감상 · 유명인 · 욕설 · 남의 이름 · 전체 이름은 이름 게시물에서도 거절한다', () => {
  const 거절 = [
    ['i love this', 'en'], ['Taylor Swift', 'en'], ['Trump', 'en'], ['Elon Musk', 'en'], ['fuck', 'en'], ['my mom', 'en'],
    ['Đẹp quá', 'vi'], ['Nguyễn Văn An', 'vi'], ['かわいい', 'ja'],
  ];
  for (const [글, 언어] of 거절) {
    assert.equal(바꿈(글, 언어, true).허용, false, `${언어} ${글}`);
    assert.equal(바꿈(글, 언어, false).허용, false, `${언어} ${글}(기본)`);
  }
  // 기본(이름 게시물이 아님)에서는 사전에 없는 한 낱말을 이름으로 보지 않는다
  assert.equal(바꿈('Шахноза', 'uz').허용, false);
  assert.equal(바꿈('Brayden', 'en').허용, false);
  assert.deepEqual(L.변환하기('Emma', { 언어: 'fr' }), { 허용: false, 언어: null, 사유: '지원하지 않는 언어' }, '모르는 언어는 던지지 않고 거절');
});

test('언어별 후보 장부 5개(운영 장부) — 스키마 · 언어 · 30종 이상(누적 허용) · 이름 중복 없음 · 이름이 그 언어 변환 표기와 같다(GD4)', () => {
  for (const 언어 of ['vi', 'ja', 'uz', 'pt-BR', 'en']) {
    const 파일 = 수집.기본후보파일경로(언어);
    assert.equal(path.relative(저장소, 파일).split(path.sep).join('/'), `docs/마케팅/기획장부/손글씨이름_후보_${언어}.json`);
    const 장부 = 수집.장부읽기(파일, 언어);
    assert.equal(장부.schema, 수집.장부스키마);
    assert.equal(장부.언어, 언어);
    assert.ok(Array.isArray(장부.후보) && 장부.후보.length >= 30, `${언어} 후보 30종 이상(운영 수집으로 늘 수 있다)`);
    const 이름들 = 장부.후보.map((x) => L.이름꼴(x.이름, 언어));
    assert.equal(new Set(이름들).size, 이름들.length, `${언어} 이름 중복 없음`);
    for (const x of 장부.후보) {
      assert.equal(typeof x.이름, 'string');
      assert.equal(typeof x.한글, 'string');
      assert.equal(typeof x.제작됨, 'boolean', `${언어} ${x.이름} 제작됨은 참거짓`);
      assert.ok(Number.isInteger(x.요청수) && x.요청수 >= 0, `${언어} ${x.이름} 요청수`);
      const r = 바꿈(x.이름, 언어, true);
      assert.equal(r.허용, true, `${언어} ${x.이름}`);
      assert.equal(x.한글, r.한글, `${언어} ${x.이름}`);
    }
  }
  assert.equal(수집.기본후보파일경로('mn'), 수집.기본후보파일, 'mn 장부 경로는 예전 그대로');
  assert.throws(() => 수집.장부읽기(수집.기본후보파일경로('vi'), 'ja'), /언어/, '다른 언어 장부는 읽지 않는다');
});

test('언어별 수집 · 다음후보 — 이름 게시물 모드로 세고, 다른 언어 장부와 섞이지 않는다', (t) => {
  const d = 임시(t);
  const 후보파일 = path.join(d, '후보_en.json');
  const 마케팅폴더 = path.join(d, '마케팅');
  fs.mkdirSync(마케팅폴더);
  const r = 수집.수집하기({ 댓글들: ['Emma', 'Emma', 'my name is Olivia', 'Brayden', 'i love this', 'Trump'], 언어: 'en', 이름게시물: true, 후보파일, 마케팅폴더, 날짜: '2026-12-09' });
  assert.equal(r.언어, 'en');
  assert.equal(r.답글수, 4);
  const 장부 = 수집.장부읽기(후보파일, 'en');
  assert.equal(장부.언어, 'en');
  assert.deepEqual(Object.fromEntries(장부.후보.map((x) => [x.이름, x.요청수])), { Emma: 2, Olivia: 1, Brayden: 1 });
  const 다음 = 수집.다음후보({ 수: 2, 언어: 'en', 후보파일, 마케팅폴더 });
  assert.deepEqual(다음.map((x) => [x.이름, x.한글]), [['Emma', '엠마'], ['Brayden', '브레이덴']]);
  // 그 언어로 만든 편(LAB_손글씨이름_<날짜>_en)이 있으면 다음 후보에서 뺀다
  const 편 = (폴더, 이름) => { fs.mkdirSync(path.join(마케팅폴더, 폴더, '게시'), { recursive: true }); fs.writeFileSync(path.join(마케팅폴더, 폴더, '게시', '준비.json'), JSON.stringify({ 이름 })); };
  편('LAB_손글씨이름_20261210_en', 'Emma');
  편('LAB_손글씨이름_20261211_vi', 'Olivia');   // 다른 언어 편은 en 후보에 영향 없음
  assert.deepEqual([...수집.제작된이름들(마케팅폴더, 'en')], ['Emma']);
  assert.deepEqual(수집.다음후보({ 수: 3, 언어: 'en', 후보파일, 마케팅폴더 }).map((x) => x.이름), ['Brayden', 'Olivia']);
  assert.deepEqual(수집.다음후보({ 수: 3, 언어: 'en', 후보파일, 마케팅폴더, 제외: ['Emma'] }).map((x) => x.이름), ['Emma', 'Brayden', 'Olivia'], '다시 세우는 자기 편 이름은 제외로 되살린다');
  // 다른 언어로 이 장부를 쓰려 하면 막는다
  assert.throws(() => 수집.수집하기({ 댓글들: ['Linh'], 언어: 'vi', 후보파일, 마케팅폴더, 날짜: '2026-12-09' }), /언어/);
});

test('제작된 다국어 이름 — 준비.json 구조화 칸이 정본이고, 두 낱말 이름(Minh Anh → 민아인)에서 Anh만 떼어 제작됨으로 치지 않는다(2026-12-09 Fable 검토 P2-4)', (t) => {
  const d = 임시(t);
  const 편 = (폴더, 준비, 기획) => {
    fs.mkdirSync(path.join(d, 폴더, '게시'), { recursive: true });
    if (준비) fs.writeFileSync(path.join(d, 폴더, '게시', '준비.json'), JSON.stringify(준비));
    if (기획) fs.writeFileSync(path.join(d, 폴더, '기획.md'), 기획);
  };
  편('LAB_손글씨이름_민아인_vi_20261216', { 언어: 'vi', 손글씨이름: { 이름: 'Minh Anh', 한글: '민아인', 음절: ['민', '아', '인'] } },
    '- 이름: Minh Anh → 민아인 (3음절: 민 · 아 · 인 · 원래 2음절: Minh · Anh)\n- 풀이: Anh → 아인\n');
  편('LAB_손글씨이름_top3_vi_20261217', { 언어: 'vi', 손글씨이름: { 이름: 'Linh', 이름들: [{ 이름: 'Linh' }, { 이름: 'Thảo' }, { 이름: 'Mai Lan' }] } }, '- 이름 1: Linh → 린\n');
  편('LAB_손글씨이름_옛_vi_20261218', null, '- 이름: Bảo Ngọc → 바오응옥 · 풀이 Ngọc → 응옥\n');
  편('LAB_손글씨이름_Vi_mn_20261216', { 손글씨이름: { 이름: 'Хулан' } }, null);
  const 만든 = 수집.제작된이름들(d, 'vi');
  assert.equal(만든.has('Anh'), false, 'Minh Anh의 Anh 단독은 제작됨이 아니다');
  assert.equal(만든.has('Ngọc'), false, '기획.md만 있는 옛 편도 긴 이름의 한 낱말 풀이는 빼다');
  for (const n of ['Minh Anh', 'Linh', 'Thảo', 'Mai Lan', 'Bảo Ngọc']) assert.equal(만든.has(n), true, n);
  assert.equal(만든.has('Хулан'), false, '_Vi_ 이름 조각의 mn 편은 vi로 세지 않는다');
  assert.deepEqual([...수집.제작된이름들(d, 'mn')], ['Хулан']);
  // 장부에 Anh 단독 요청이 있으면 다음 후보로 그대로 남는다
  const 후보파일 = path.join(d, '후보_vi.json');
  수집.수집하기({ 댓글들: ['Anh', 'Anh', 'Linh'], 언어: 'vi', 이름게시물: true, 후보파일, 마케팅폴더: d, 날짜: '2026-12-09' });
  assert.deepEqual(수집.다음후보({ 수: 3, 언어: 'vi', 후보파일, 마케팅폴더: d }).map((x) => x.이름), ['Anh']);
});

test('언어 생략(mn) 수집 · 다음후보로 손글씨이름_후보_vi.json을 부르면 언어 불일치로 멈춘다(2026-12-09 Fable 검토 P1-2)', (t) => {
  const d = 임시(t);
  const 후보파일 = path.join(d, '손글씨이름_후보_vi.json');
  fs.copyFileSync(수집.기본후보파일경로('vi'), 후보파일);
  const 원본 = fs.readFileSync(후보파일, 'utf8');
  assert.throws(() => 수집.수집하기({ 댓글들: ['Хулан'], 후보파일, 마케팅폴더: d, 날짜: '2026-12-09' }), /언어가 vi인데 mn/);
  assert.throws(() => 수집.다음후보({ 후보파일, 마케팅폴더: d }), /언어가 vi인데 mn/);
  assert.throws(() => 수집.장부읽기(후보파일, 'mn'), /언어/);
  assert.equal(fs.readFileSync(후보파일, 'utf8'), 원본);
  assert.equal(수집.장부읽기(후보파일, 'vi').언어, 'vi');
});

const 거절 = (글, 언어, 이름게시물 = true) => L.변환하기(글, { 언어, 이름게시물 });

test('GD2 — 일본어 붙여 쓴 성+이름(가나 · 한자 · 로마자)은 전체 이름으로 막고, 단독 성 · 정본 이름은 그대로', () => {
  for (const [글, 게시물] of [['名前はやまだたろうです', false], ['やまだたろう', true], ['たなかはるか', true], ['山田太郎', true], ['yamadataro', true], ['ヤマダタロウ', true]]) {
    const r = 거절(글, 'ja', 게시물);
    assert.equal(r.허용, false, 글);
    assert.equal(r.사유, '전체 이름(일본어 성+이름)', 글);
  }
  assert.equal(거절('ゆういちろう', 'ja').허용, false, '사전에 없는 순수 가나 6글자 이상');
  assert.equal(거절('Suzuki', 'ja').한글, '스즈키', '단독 성은 그대로');
  assert.equal(거절('さくら', 'ja').한글, '사쿠라');
  assert.equal(거절('Satomi', 'ja').허용, true, 'sato(さと)는 さとう 성이 아니다');
});

test('GD5 — 일본어 감상 댓글 속 ハングル · 韓国語는 이름 요청이 아니다(だいすき → だい 오판 없음)', () => {
  for (const 글 of ['ハングルだいすき！', '韓国語大好き！', 'ハングルかわいい！']) {
    assert.equal(거절(글, 'ja').허용, false, `${글} 이름게시물`);
    assert.equal(거절(글, 'ja', false).허용, false, `${글} 기본`);
  }
  const r = 거절('ありがとう！名前はさくらです', 'ja', false);
  assert.equal(r.한글, '사쿠라', '명시 지시어(名前は)가 있으면 감상말이 있어도 이름');
});

test('GD6 — 우즈베크어 유니코드 아포스트로피(Doʻstim · Oʻgʻlim · Doʼstim)도 관계어로 막는다', () => {
  for (const 글 of ['Doʻstim', 'Oʻgʻlim', 'Doʼstim', 'Do’stim']) {
    const r = 거절(글, 'uz');
    assert.equal(r.허용, false, 글);
    assert.equal(r.사유, '남의 이름', 글);
    assert.equal(L.안전검사(글, { 언어: 'uz', 이름게시물: true }).허용, false);
  }
  assert.equal(거절("Ulugʻbek", 'uz').한글, '울루그벡', '이름 속 ʻ는 그대로 이름');
});

test('GD10 — 베트남어 「Tên em là Viet」의 Viet는 채움말이 아니라 이름 Việt', () => {
  const r = 거절('Tên em là Viet', 'vi', false);
  assert.equal(r.허용, true);
  assert.equal(r.이름, 'Việt');
  assert.equal(r.한글, '비엣');
  assert.equal(거절('Viết tên em là Linh', 'vi', false).한글, '린', '성조 있는 viết는 채움말 그대로');
});

test('GD11 — 일본어 로마자 n\' 경계(Shin\'ichi · Ken\'ichi · Jun\'ichi)를 ん으로 지킨다', () => {
  assert.equal(거절("Shin'ichi", 'ja').한글, '신이치');
  assert.equal(거절("Ken'ichi", 'ja').한글, '켄이치');
  assert.equal(거절('Jun’ichi', 'ja').한글, '준이치');
  assert.equal(L.로마자를가나로("shin'ichi"), 'しんいち');
});

test('GE4 — 기획.md의 한 글자 일본 이름(蓮 → 렌)도 만든 이름으로 센다', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ge4-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 편 = path.join(d, 'LAB_손글씨이름_蓮_ja_20261216');
  fs.mkdirSync(편, { recursive: true });
  fs.writeFileSync(path.join(편, '기획.md'), '# 손글씨이름\n\n蓮 → 렌\n');
  assert.ok(수집.제작된이름들(d, 'ja').has('蓮'));
});

// ─────────────── 2026-12-09 카본 · GPT 6.2 아스트라 핵심 등급 지적(B절) ───────────────
const 둘다 = (글, 언어) => [거절(글, 언어, false), 거절(글, 언어, true)];

test('E1 — 일본어 감사 댓글(書いてくれてありがとう)은 이름 지시가 아니고, 조각(くれて · です)만 남으면 거절', () => {
  for (const 글 of ['書いてくれてありがとう！', 'ハングル書いてくれてありがとう', '私の名前書いてくれてありがとう', 'かいてくれてありがとう']) {
    for (const r of 둘다(글, 'ja')) assert.equal(r.허용, false, 글);
  }
  assert.equal(거절('ありがとう！名前はさくらです', 'ja', false).한글, '사쿠라', '명시 이름 꼴(名前は)은 그대로');
  assert.equal(거절('ありがとう！なまえはゆいです', 'ja', true).한글, '유이');
});

test('E2 — 일본어 로마자 욕설 · 비속어(chinko · manko · baka · kuso · kimoi · uzai)는 가나로 옮겨 다시 막는다', () => {
  for (const 글 of ['chinko', 'manko', 'baka', 'Baka', 'kuso', 'kimoi', 'uzai', 'my name is baka', 'Namae wa Kuso']) {
    for (const r of 둘다(글, 'ja')) assert.equal(r.허용, false, 글);
    assert.equal(L.안전검사(글, { 언어: 'ja', 이름게시물: true }).허용, false, 글);
  }
  assert.equal(거절('Sakura', 'ja').한글, '사쿠라');
});

test('E4 — 베트남어 제3자 관계어(chị em · chị của em · anh em · con em …)는 남의 이름', () => {
  for (const 글 of ['Tên chị em là Linh', 'Tên chị của em là Linh', 'Tên anh em là Minh', 'Tên anh của em là Minh', 'Tên con em là Mai', 'Tên em của mình là Lan', 'Tên của chị là Linh']) {
    for (const r of 둘다(글, 'vi')) { assert.equal(r.허용, false, 글); assert.equal(r.사유, '남의 이름', 글); }
  }
  assert.equal(거절('Tên em là Linh', 'vi', false).한글, '린');
});

test('E5 — 사전 밖 가타카나 이름은 이름 칸에 가타카나 원문 그대로 남긴다', () => {
  for (const [글, 한글] of [['エリカ', '에리카'], ['アーニャ', '아냐'], ['レオナ', '레오나']]) {
    const r = 거절(글, 'ja');
    assert.equal(r.허용, true, 글);
    assert.equal(r.이름, 글);
    assert.equal(r.원래이름, 글);
    assert.equal(r.한글, 한글);
  }
  assert.equal(거절('えりか', 'ja').이름, 'えりか', '히라가나도 그대로');
});

test('GE1 — 마크론 · 하이픈 로마자 성+이름(Yamada-Tōru · Tanaka-Yūki)은 전체 이름으로 막는다', () => {
  for (const 글 of ['Yamada-Tōru', 'Tanaka-Yūki', 'Satō-Haruka', 'yamada-taro']) {
    for (const r of 둘다(글, 'ja')) assert.equal(r.허용, false, 글);
    assert.equal(거절(글, 'ja').사유, '전체 이름(일본어 성+이름)', 글);
  }
  assert.equal(거절('Yūki', 'ja').허용, true, '성 없는 마크론 이름은 그대로');
});

test('GE2 — 폭 없는 글자를 끼운 핸들(@\\u200Bsakura · ＠\\u2060emma)도 막는다', () => {
  for (const [글, 언어] of [['@​sakura', 'ja'], ['@​sakura', 'en'], ['＠⁠emma', 'en'], ['@﻿linh', 'vi'], ['@­anujin', 'mn'], ['name is @‌sakura', 'en']]) {
    for (const r of 둘다(글, 언어)) { assert.equal(r.허용, false, 글); assert.equal(r.사유, '연락처 · 핸들 · 주소', 글); }
  }
});

test('GE6 — 베트남어 사전은 구별자(ư · ơ · â …)를 지켜 찾는다(Hưng은 Hùng이 아니다)', () => {
  const 흥 = 거절('Tên em là Hưng', 'vi', false);
  assert.equal(흥.허용, true);
  assert.equal(흥.이름, 'Hưng');
  assert.equal(흥.한글, '흥');
  assert.equal(흥.출처, '규칙');
  const 훙 = 거절('Hung', 'vi');
  assert.equal(훙.이름, 'Hùng');
  assert.equal(훙.한글, '훙');
  assert.equal(거절('Thảo', 'vi').한글, '타오');
  assert.equal(거절('Thao', 'vi').한글, '타오', '순수 ASCII는 전체 벗김 검색');
  assert.equal(거절('Huong', 'vi').이름, 'Hương');
  assert.equal(거절('Tên em là Hung', 'vi', false).이름, 'Hùng', '성조만 없는 꼴은 2단계로 맞춘다');
});

test('GE7 — 베트남어 감상문(Tên Linh đẹp quá!) · 다국어 부정 요청(Não escreva meu nome …)은 거절', () => {
  for (const r of 둘다('Tên Linh đẹp quá!', 'vi')) assert.equal(r.허용, false);
  for (const r of 둘다('Linh dễ thương quá', 'vi')) assert.equal(r.허용, false);
  assert.equal(거절('Tên em là Linh, đẹp quá', 'vi', false).한글, '린', '1인칭 자기소개가 있으면 받는다');
  for (const [글, 언어] of [['Não escreva meu nome', 'pt-BR'], ['Nao escreva meu nome Ana', 'pt-BR'], ["Don't write my name Emma", 'en'], ['do not write Emma', 'en'], ['Không viết tên em Linh', 'vi'], ['Đừng viết tên Linh', 'vi'], ['さくらは書かないで', 'ja'], ['Ismimni yozmang Madina', 'uz']]) {
    for (const r of 둘다(글, 언어)) assert.equal(r.허용, false, 글);
    assert.equal(L.안전검사(글, { 언어, 이름게시물: true }).허용, false, 글);
  }
});

test('GE8 — 성조 없는 「tieng han」 · 「tieng viet」 두 어절 구는 통째로 지운다', () => {
  for (const r of 둘다('viet bang tieng han', 'vi')) assert.equal(r.허용, false);
  for (const r of 둘다('viết bằng tiếng hàn quốc', 'vi')) assert.equal(r.허용, false);
  assert.equal(거절('viet Linh bang tieng han', 'vi', true).한글, '린');
  assert.equal(거절('viet Linh bang tieng han', 'vi', false).허용, false, '2026-12-10 F1: 일반 게시물은 tên · 자기소개가 있어야 한다');
  assert.equal(거절('Linh tieng viet', 'vi', true).한글, '린');
});

test('GE9 — 가타카나 감상말(アリガトウ · カワイイ · スゴイ)도 감상으로 막는다', () => {
  for (const 글 of ['アリガトウ', 'カワイイ', 'スゴイ', 'アリガトウ！', 'スゴイ！カワイイ']) {
    for (const r of 둘다(글, 'ja')) assert.equal(r.허용, false, 글);
  }
});

test('GE10 — 우즈베크 키릴 이름(Мадина)은 라틴 정본 사전(Madina → 마디나)과 맞춘다', () => {
  const r = 거절('Мадина', 'uz');
  assert.equal(r.허용, true);
  assert.equal(r.원래이름, 'Мадина');
  assert.equal(r.이름, 'Madina');
  assert.equal(r.한글, '마디나');
  assert.equal(r.출처, '사전');
  assert.equal(거절('Исмим Улуғбек', 'uz', false).이름, "Ulug'bek");
});

test("GE11 — 영어 자기소개 I'm Emma · Im Emma · I am Emma는 모집글 · 일반글 모두 받는다", () => {
  for (const 글 of ["I'm Emma", 'I’m Emma', 'Im Emma', 'I am Emma', "Hi, I'm Emma", "Hello! I'm Emma"]) {
    for (const r of 둘다(글, 'en')) { assert.equal(r.허용, true, 글); assert.equal(r.한글, '엠마', 글); }
  }
  assert.equal(거절("Hi, I'm Brayden", 'en', false).이름, 'Brayden', '사전 밖 이름도 대문자 자기소개면 받는다');
  for (const 글 of ["I'm tired", "I'm so happy", 'I am korean']) for (const r of 둘다(글, 'en')) assert.equal(r.허용, false, 글);
});

test("GE12 — 이름 속 아포스트로피(D’Andre · O'Connor)는 원래이름 · 이름에 남긴다", () => {
  const a = 거절('D’Andre', 'en');
  assert.equal(a.허용, true);
  assert.equal(a.원래이름, "D'Andre");
  assert.equal(a.이름, "D'Andre");
  assert.match(a.한글, /^[가-힣]+$/);
  const o = 거절("my name is O'Connor", 'en', false);
  assert.equal(o.이름, "O'Connor");
  assert.equal(거절("Meu nome é D'Ávila", 'pt-BR', false).이름, "D'Ávila");
  assert.equal(거절('Ulugʻbek', 'uz').이름, "Ulug'bek", 'uz o\' · g\'는 그대로');
  assert.equal(거절("Shin'ichi", 'ja').한글, '신이치', "ja n' 경계는 그대로");
  assert.equal(L.이름꼴('d’andre', 'en'), "D'Andre");
});

test("GE17 — 언어 별칭 표는 프로토타입이 없다(언어정규화('constructor') === null)", () => {
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) assert.equal(L.언어정규화(k), null, k);
  assert.equal(L.언어정규화('PT_BR'), 'pt-BR');
  assert.equal(L.변환하기('Emma', { 언어: 'constructor' }).사유, '지원하지 않는 언어');
});

test('2026-12-10 r2 — F1 일반 게시물 신호 · F2 · GF10 · GF14 베트남어 · F3 실명겸감상 · GF5 · GF13 일본어 · GF6 폭 없는 공백 · GF11 Tứ', () => {
  const 됨 = (글, 언어, 게시물, 한글) => { const r = L.변환하기(글, { 언어, 이름게시물: 게시물 }); assert.equal(r.허용, true, `${글} ${r.사유}`); if (한글) assert.equal(r.한글, 한글, 글); };
  const 안됨 = (글, 언어, 게시물) => assert.equal(L.변환하기(글, { 언어, 이름게시물: 게시물 }).허용, false, `${글} ${게시물}`);
  // F1 · GF9: 일반 게시물은 채널 주제어만으로 신호를 켜지 않고, 물음표 질문은 자기소개가 없으면 거절
  for (const [글, 언어] of [['Em muốn học tiếng Hàn', 'vi'], ['Eu amo aprender coreano', 'pt-BR'], ['Is Emma a Korean name?', 'en'], ['ねこをハングルで書いてください', 'ja']]) 안됨(글, 언어, false);
  for (const [글, 언어] of [['My name is Emma', 'en'], ["I'm Emma", 'en'], ['Tên em là Linh', 'vi'], ['名前はさくらです', 'ja'], ['Ismim Madina', 'uz'], ['Meu nome é Lucas', 'pt-BR']]) 됨(글, 언어, false);
  // F2 · GF10 · GF14
  for (const g of [false, true]) { 안됨('Tên chị là Linh', 'vi', g); 안됨('Tên anh là Nam', 'vi', g); }
  안됨('Tên tôi là Nguyễn Bằng', 'vi', true);
  안됨('Tên em là Minh Thương', 'vi', true);
  됨('Tên em là Thương', 'vi', false, '트엉');
  됨('Ten minh la Linh', 'vi', false, '린');
  됨('Minh', 'vi', true, '민');
  됨('Viết tên Linh bằng tiếng Hàn giúp mình', 'vi', false, '린');
  // F3: 실명겸감상
  for (const 글 of ['Grace', 'Joy']) 됨(글, 'en', true);
  for (const 글 of ['Happy', 'Lucky']) 안됨(글, 'en', true); // r3 A4: happy · lucky는 my name is 뒤에서만
  됨('My name is Grace', 'en', false, '그레이스');
  됨('Meu nome é Bela', 'pt-BR', false, '벨라');
  됨('Bela', 'pt-BR', true);
  for (const g of [false, true]) { 안됨('So happy!', 'en', g); 안됨('Very lucky!', 'en', g); 안됨('Que bela!', 'pt-BR', g); 안됨("I'm so happy", 'en', g); }
  // GF5: 하이픈 두 조각 성씨(무장음 로마자 포함), 단독 성은 그대로
  for (const 글 of ['Yui-Yamada', 'Sato-Haruka', 'Ito-Yui']) 안됨(글, 'ja', true);
  됨('Sato', 'ja', true);
  // GF13: 가타카나 욕설
  for (const 글 of ['シネ', 'チンコ', 'マンコ', 'バカ', 'クソ']) 안됨(글, 'ja', true);
  // GF6: 핸들은 폭 없는 글자를 지우고, 이름은 그 자리를 빈칸으로
  const 폭 = String.fromCharCode(0x200B);
  안됨(`@${폭}sakura`, 'ja', true);
  안됨(`Emma${폭}Smith`, 'en', true);
  // GF11: Tứ는 Tú(뚜)로 붙지 않는다
  assert.notEqual(L.변환하기('Tứ', { 언어: 'vi', 이름게시물: true }).한글, '뚜');
  됨('Tú', 'vi', true, '뚜');
});

test('2026-12-09 r3 — 감탄 실명겸감상 · 일반 게시물 질문/평서/감상 · 영어 자기소개 · pt 소유구 · 소개 뒤 마디 보호 · 가나 성씨 · Tám', () => {
  const 됨 = (글, 언어, 게시물, 한글) => { const r = L.변환하기(글, { 언어, 이름게시물: 게시물 }); assert.equal(r.허용, true, `${글} ${r.사유}`); if (한글) assert.equal(r.한글, 한글, 글); };
  const 안됨 = (글, 언어, 게시물) => assert.equal(L.변환하기(글, { 언어, 이름게시물: 게시물 }).허용, false, `${글} ${게시물}`);
  for (const g of [false, true]) for (const [글, 언어] of [['Happy!', 'en'], ['Lucky!', 'en'], ['Bela!', 'pt-BR'], ["I'm Happy!", 'en'], ['I am Lucky!', 'en'], ["I'm Happy", 'en'], ['I am Lucky', 'en']]) 안됨(글, 언어, g);
  됨('My name is Happy', 'en', false, '해피');
  for (const 글 of ['Is Emma a Korean name? lol', 'Is Emma a Korean name?!', 'Is Emma a Korean name', 'Emma is a Korean name', 'Brayden is a cute name!', 'I love the name Emma']) 안됨(글, 'en', false);
  for (const [글, 언어, 한글] of [['My name is Linh', 'vi', '린'], ['My name is Madina', 'uz', '마디나'], ['My name is Júlia', 'pt-BR', '줄리아']]) 됨(글, 언어, false, 한글);
  for (const g of [false, true]) { 안됨('Escreve o nome da Júlia', 'pt-BR', g); 안됨('O nome do Pedro em coreano', 'pt-BR', g); }
  for (const 글 of ['Tên em là Minh Thương', 'Tên em là Minh Thương'.normalize('NFD'), 'Tên em là Minh Viet']) 안됨(글, 'vi', false);
  안됨('Ismim Aziz Omad', 'uz', false);
  됨('Tên em là Linh, đẹp quá', 'vi', false, '린');
  됨('さとゆき', 'ja', true, '사토유키');
  안됨('Sato-Haruka', 'ja', true);
  됨('Tên em là Tám', 'vi', false, '땀');
});

test('2026-12-09 r3 — GA26 음절 합 · A13 · GA7 · GA28 바뀜 · 갱신 단조 · 무변경 미쓰기 · GA2 서버 신뢰후보', (t) => {
  const 항 = (o) => ({ 이름: 'Ren', 한글: '렌', 음절: ['렌'], 요청수: 1, 제작됨: false, ...o });
  const 장 = (후보) => ({ schema: 'synk-handwriting-name-queue/v1', 언어: 'ja', 갱신: null, 후보 });
  assert.equal(수집.장부손상(장([항()]), 'ja'), null);
  assert.match(String(수집.장부손상(장([항({ 음절: ['민'] })]), 'ja')), /손상/);
  assert.match(String(수집.장부손상(장([항({ 이름: 'Emma', 한글: '엠마', 음절: ['엠'] })]), 'ja')), /손상/);
  const d = 임시(t);
  const 마케팅폴더 = path.join(d, '마케팅');
  fs.mkdirSync(마케팅폴더);
  const 후보파일 = path.join(d, '후보_en.json');
  수집.수집하기({ 댓글들: ['Emma'], 언어: 'en', 이름게시물: true, 후보파일, 마케팅폴더, 날짜: '2026-12-12' });
  // 늦게 온 과거 날짜 요청은 갱신을 되돌리지 못한다
  수집.수집하기({ 댓글들: ['Liam'], 언어: 'en', 이름게시물: true, 후보파일, 마케팅폴더, 날짜: '2026-12-10' });
  assert.equal(수집.장부읽기(후보파일, 'en').갱신, '2026-12-12');
  // 아무것도 안 바뀌면 쓰지 않는다
  fs.utimesSync(후보파일, new Date(0), new Date(0));
  수집.수집하기({ 댓글들: ['hello'], 언어: 'en', 이름게시물: true, 후보파일, 마케팅폴더, 날짜: '2026-12-13' });
  assert.equal(fs.statSync(후보파일).mtimeMs, 0, '무변경 미쓰기');
  // 제작됨만 바뀌어도 바뀜(갱신 · 쓰기)
  fs.mkdirSync(path.join(마케팅폴더, 'LAB_손글씨이름_20261214_en', '게시'), { recursive: true });
  fs.writeFileSync(path.join(마케팅폴더, 'LAB_손글씨이름_20261214_en', '게시', '준비.json'), JSON.stringify({ 이름: 'Emma' }));
  수집.수집하기({ 댓글들: [], 언어: 'en', 이름게시물: true, 후보파일, 마케팅폴더, 날짜: '2026-12-14' });
  const 장부 = 수집.장부읽기(후보파일, 'en');
  assert.equal(장부.후보.find((x) => x.이름 === 'Emma').제작됨, true);
  assert.equal(장부.갱신, '2026-12-14');
  // GA2: 받기.cjs가 넘기는 서버 확정 항목(감상어와 겹치는 실명)은 신뢰후보로 받고, 그 밖 거절 사유는 그대로
  const vi = path.join(d, '후보_vi.json');
  const 항목 = (text, 한글, 음절, commentId) => ({ text, commentId, 한글, 음절 });
  const r = 수집.수집하기({ 입력: [항목('Thương', '트엉', ['트', '엉'], 'aaaaaaaaaaaaaaaa'), 항목('Hay', '하이', ['하', '이'], 'bbbbbbbbbbbbbbbb'), 항목('Trump', '트럼프', ['트', '럼', '프'], 'cccccccccccccccc')], 언어: 'vi', 이름게시물: true, 신뢰후보: true, 수락키반영: true, 후보파일: vi, 마케팅폴더, 날짜: '2026-12-14' });
  assert.deepEqual(r.수락키, ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb']);
  assert.deepEqual(수집.장부읽기(vi, 'vi').후보.map((x) => [x.이름, x.한글]).sort(), [['Hay', '하이'], ['Thương', '트엉']]);
  const uz = path.join(d, '후보_uz.json');
  수집.수집하기({ 입력: [항목('Omad', '오마드', ['오', '마', '드'], 'dddddddddddddddd')], 언어: 'uz', 이름게시물: true, 신뢰후보: true, 후보파일: uz, 마케팅폴더, 날짜: '2026-12-14' });
  assert.deepEqual(수집.장부읽기(uz, 'uz').후보.map((x) => x.이름), ['Omad']);
  assert.equal(수집.수집하기({ 입력: [항목('Hay', '하이', ['하', '이'], 'eeeeeeeeeeeeeeee')], 언어: 'vi', 이름게시물: true, 후보파일: path.join(d, 'x_vi.json'), 마케팅폴더, 날짜: '2026-12-14' }).답글수, 0, '신뢰후보 없이는 그대로 거절');
});

test('2026-12-09 r5 — 자기소개 · 요청 분리, 소개 뒤 보호 구간과 꼬리, 이름 게시물 감상 차단, 실명겸감상 이모지, Satoyuki, 신뢰후보 재변환', (t) => {
  const 본다 = (기대, 언어, 게시물들, 글들) => { for (const g of 게시물들) for (const 글 of 글들) { const r = L.변환하기(글, { 언어, 이름게시물: g }); assert.equal(r.허용, 기대, `${글} ${g} ${r.사유}`); } };
  const 둘 = [false, true];
  // 1: 일반 낱말 번역 요청은 자기소개가 아니다
  본다(false, 'en', [false], ['Please write kimchi in Korean', 'Can you please write kimchi in Korean?']);
  본다(false, 'vi', [false], ['Viết tên kimchi bằng tiếng Hàn', 'Viết tên Linh bằng tiếng Hàn được không?']);
  본다(true, 'vi', 둘, ['Viết tên Linh bằng tiếng Hàn giúp mình']);
  // 2: 보호 구간
  본다(true, 'en', 둘, ['My name is Emma in Korean', 'My name is Emma in Hangul', 'My name is Emma thanks']);
  본다(true, 'pt-BR', 둘, ['Meu nome é Ana em Coreano', 'Meu nome é Ana obrigada']);
  본다(true, 'vi', 둘, ['Tên em là Linh nhé', 'Tên em là Linh viết giúp em ạ']);
  본다(true, 'uz', 둘, ['Ismim Madina koreyscha yozib bering', 'Ismimni yozib bering Madina']);
  본다(false, 'vi', 둘, ['👋Tên em là Minh Thương', 'Tên em là Minh viet', 'ten em la minh viet']);
  본다(false, 'en', 둘, ['Call me Chris Love', "I'm Taylor Love"]);
  본다(false, 'uz', 둘, ['Ismimni Aziz Omad', 'Ismimni Karimov Omad']);
  // 3: 이름 게시물의 감상 문장
  본다(false, 'pt-BR', 둘, ['Eu amo aprender coreano']);
  본다(false, 'uz', 둘, ['Koreyscha juda qiyin']);
  본다(false, 'en', 둘, ['Emma is a cute name!']);
  // 4: 실명겸감상
  본다(false, 'pt-BR', 둘, ['Bela!', 'Bela 😍']);
  본다(false, 'uz', 둘, ['Omad 🍀']);
  본다(false, 'en', [true], ['Happy!', 'Lucky!', 'Write happy please', 'Write Hope please!']);
  본다(true, 'en', [true], ['Write Hope please']);
  본다(true, 'en', 둘, ['My name is Grace!', "My name's Grace", 'My name’s Grace']);
  본다(true, 'vi', 둘, ['My name is Thương', 'Tên em là Thương', 'Tên em là Thương!']);
  본다(true, 'uz', 둘, ['My name is Omad', 'Ismim Omad']);
  // 5: 무장음 성씨는 하이픈 로마자에만
  assert.equal(L.변환하기('Satoyuki', { 언어: 'ja', 이름게시물: true }).한글, '사토유키');
  본다(false, 'ja', [true], ['Sato-Haruka']);
  // 10: 서버 한글이 실제 음차와 다르면 받지 않는다
  const d = 임시(t);
  const 받음 = (언어, text, 한글) => { const 후보파일 = path.join(d, `${언어}_${text}_${한글}.json`); 수집.수집하기({ 입력: [{ text, commentId: 'aaaaaaaaaaaaaaaa', 한글, 음절: [...한글] }], 언어, 이름게시물: true, 신뢰후보: true, 후보파일, 마케팅폴더: d, 날짜: '2026-12-14' }); return fs.existsSync(후보파일) ? 수집.장부읽기(후보파일, 언어).후보.map((x) => x.한글) : []; };
  // r6 GA1: Thương처럼 혼자 바뀌는 이름도 서버가 준 한글이 다르면 장부에 넣지 않는다
  for (const [언어, 이름, 한글, 기대] of [['vi', 'Thương', '트엉', ['트엉']], ['vi', 'Hay', '하이', ['하이']], ['uz', 'Omad', '오마드', ['오마드']], ['pt-BR', 'Bela', '벨라', ['벨라']], ['en', 'Happy', '해피', ['해피']], ['vi', 'Hay', '민수', []], ['vi', 'Thương', '민', []]]) assert.deepEqual(받음(언어, 이름, 한글), 기대, `${이름} ${한글}`);
});

test('2026-12-10 r6 — 신뢰후보 한글 전수 대조(혼자 바뀌는 이름도) · Lindo · Sao 복구', (t) => {
  const d = 임시(t);
  const 받음 = (언어, text, 한글, 음절 = [...한글]) => {
    const 후보파일 = path.join(d, `${언어}_${text}_${한글}_${JSON.stringify(음절)?.length}.json`);
    const r = 수집.수집하기({ 입력: [{ text, commentId: 'aaaaaaaaaaaaaaaa', 한글, 음절 }], 언어, 이름게시물: true, 신뢰후보: true, 수락키반영: true, 후보파일, 마케팅폴더: d, 날짜: '2026-12-14' });
    const 장부 = fs.existsSync(후보파일) ? 수집.장부읽기(후보파일, 언어).후보.map((x) => [x.이름, x.한글]) : [];
    assert.equal(r.수락키.length, 장부.length, `${text} ${한글} 수락키는 장부에 든 것만`);
    return 장부;
  };
  for (const [언어, 이름, 한글] of [['pt-BR', 'Lindo', '린두'], ['vi', 'Sao', '사오'], ['vi', 'Thương', '트엉'], ['vi', 'Hay', '하이'], ['en', 'Emma', '엠마'], ['ja', 'Haruto', '하루토']]) assert.deepEqual(받음(언어, 이름, 한글), [[이름, 한글]], 이름);
  for (const [언어, 이름, 한글] of [['vi', 'Thương', '민'], ['en', 'Emma', '민수'], ['vi', 'Hay', '민수'], ['vi', 'Sao', '민수'], ['en', 'Trump', '트럼프'], ['en', 'Nice', '나이스']]) assert.deepEqual(받음(언어, 이름, 한글), [], `${이름} ${한글}`);
  assert.deepEqual(받음('en', 'Emma', '엠마', null), [], '음절 없는 서버 항목');
  assert.deepEqual(받음('en', 'Emma', '엠마', ['엠']), [], '음절이 한글과 다르다');
});

test('2026-12-10 r6 — 이름 변환기: 곡선 아포스트로피 · 꼬리 구 · 1인칭 부탁 · 표기 질문 · 감상 기호 · 하이픈 무장음', () => {
  const 본다 = (기대, 언어, 게시물들, 글들) => { for (const g of 게시물들) for (const 글 of 글들) { const r = L.변환하기(글, { 언어, 이름게시물: g }); assert.equal(r.허용, 기대, `${글} ${g} ${r.사유}`); } };
  const 둘 = [false, true];
  // A2 · GA11
  본다(false, 'en', 둘, ['My name’s Chris Love', 'My names Chris Love']);
  본다(true, 'en', 둘, ['My name’s Grace', "My name's Happy!", 'My name’s Lucky!', 'My names Happy', 'My name is Happy']);
  본다(true, 'vi', 둘, ['My name’s Thương', 'My name’s Linh']);
  // GA1 · GA2: 감상 · 채움말과 겹치는 실명은 명시 자기소개 뒤 대문자일 때만
  본다(true, 'pt-BR', 둘, ['Meu nome é Lindo', 'Me chamo Lindo']);
  본다(true, 'vi', 둘, ['Tên em là Sao']);
  본다(false, 'pt-BR', 둘, ['Lindo', 'Lindo!', 'meu nome é lindo']);
  본다(false, 'vi', 둘, ['Sao', 'Tên em là sao?']);
  // GA6 · GA9
  본다(false, 'vi', 둘, ['Tên em là Minh Viết', 'Tên em là Minh viet', 'Tên em là Linh viết tên Mai']);
  for (const 글 of ['Tên em là Linh viết giúp em', 'Tên em là Linh viết bằng tiếng Hàn', 'Tên em là Linh viết cho em với ạ', 'My name is Linh many thanks']) 본다(true, 'vi', 둘, [글]);
  assert.equal(바꿈('Tên em là Linh viết giúp em', 'vi').한글, '린');
  for (const 글 of ['Meu nome é Ana muito obrigada', 'Meu nome é Ana mt obrigado']) assert.equal(바꿈(글, 'pt-BR').한글, '아나', 글);
  for (const 글 of ['My name is Emma many thanks', 'My name is Emma thanks a lot', 'My name is Emma thank you so much']) assert.equal(바꿈(글, 'en').한글, '엠마', 글);
  // GA7: 일반 게시물의 요청은 1인칭 부탁이 있어야
  본다(true, 'vi', 둘, ['Viết tên Linh bằng tiếng Hàn giúp mình']);
  본다(false, 'vi', [false], ['Viết tên cho Linh', 'Viết tên Linh bằng tiếng Hàn']);
  본다(true, 'vi', [true], ['Viết tên cho Linh', 'Viết tên Linh bằng tiếng Hàn']);
  // GA8: 표기 질문은 이름 게시물에서도 이름이 아니다
  본다(false, 'en', 둘, ['How do you write kimchi in Korean?', 'how do you write kimchi', 'What is kimchi?']);
  본다(false, 'pt-BR', 둘, ['Como escreve saudade em coreano?', 'Como se escreve saudade']);
  본다(false, 'vi', 둘, ['Viết kimchi như thế nào?']);
  본다(false, 'ja', 둘, ['どう書く？キムチ']);
  본다(true, 'en', [true], ['Emma?', 'My name is Emma?', 'How do you write my name Emma?']);
  // GA10
  본다(true, 'pt-BR', [true], ['Bela', 'Bela.']);
  본다(true, 'uz', [true], ['Omad']);
  본다(true, 'en', [true], ['Grace', 'Write Hope please', 'My name is Grace!']);
  본다(false, 'pt-BR', 둘, ['Bela!', 'Bela 😍', 'Bela ♡', 'Bela <3', 'Bela?']);
  본다(false, 'uz', 둘, ['Omad 🍀', 'Omad :)', 'Omad ^^']);
  // GA13
  for (const 글 of ['Satoyuki', 'Sa-toyuki']) assert.equal(바꿈(글, 'ja', true).한글, '사토유키', 글);
  본다(false, 'ja', 둘, ['Sato-Haruka', 'Sato-Ha-ruka', 'Yamada-Tōru', 'Yamadataro']);
});
