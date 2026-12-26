/* 전용 편틀 — LAB 09:00 손글씨이름(docs/마케팅/LAB_손글씨이름틀) · 14:00 오팔린 실사(docs/마케팅/LAB_오팔린틀) (2026-12-07).
 *
 * 왜: 몽골 하루 3편 B안의 두 별칸은 tools/편틀(Remotion 이야기 틀)이 아닌 제 틀로 세운다(tools/편틀/틀.json 「다른틀」).
 *   손 복사로 세우면 형식 · 칸 시각 · 이름 표기 · 멤버 순번이 어긋나 올리기전검사 slot-format-mismatch · 시각 다양성 ㉘에서야 걸린다.
 * 보는 것: 한글 자동 변환 · 다음 이름 후보 연동 · 안전 필터 · 덮어쓰기 막기 · 준비.json이 편형식판정 · slotTimeFindings · 포맷of를 지나는지,
 *   오팔린 멤버 · 포맷 순번, 엔드카드 SVG 이스케이프. 편 폴더 · 마케팅 폴더 · 후보 장부는 모두 임시 폴더에서 만든다.
 */
'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict'); // 느슨한 비교로 타입이 다른 값이 지나가지 않게(2026-12-07 CC7 · GC19)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 손글씨틀 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', '새편.mjs');
const 오팔린틀 = path.join(REPO, 'docs', '마케팅', 'LAB_오팔린틀', '틀', '새편.mjs');
const 엔드카드틀 = path.join(REPO, 'docs', '마케팅', 'LAB_오팔린틀', '틀', '엔드카드.mjs');
const 이야기관문 = require('../tools/lib/LAB이야기관문.js');
const 검사 = require('../tools/올리기전검사.js');
const 묶음 = require('../tools/lib/게시묶음.js');
const 수집 = require('../tools/손글씨이름수집.js');
const { 포맷of } = require('../tools/실사학습환류.js');
const { 다른틀찾기, 틀읽기 } = require('../tools/새편.js');

const 들이기 = (f) => import(pathToFileURL(f).href);
// 시험이 만든 임시 폴더는 모두 기억했다가 끝에 지운다(GB17). 잠금 DB도 시험 전용 임시 폴더에 둔다.
const 임시들 = new Set();
const 임시 = (이름) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `synk-편틀-${이름}-`)); 임시들.add(d); return d; };
after(() => { for (const d of 임시들) fs.rmSync(d, { recursive: true, force: true }); });
// 모든 --실행 시험은 시험 전용 잠금 폴더를 쓴다 — 실제 os.tmpdir()/synk-template-locks의 운영 잠금과 엉키지 않는다(CC10).
// 함수 호출에는 잠금폴더를 직접 넘기고, CLI 자식 실행은 SYNK_TEMPLATE_LOCK_DIR로 같은 폴더를 받는다.
const 시험잠금 = 임시('시험잠금');
process.env.SYNK_TEMPLATE_LOCK_DIR = 시험잠금;
const 부품없음 = () => 임시('부품'); // 빈 부품 자리 — 진짜 부품 자리에 손대지 않는다
const 판시각들 = (준비) => 준비.판.map((p) => p.시각);
const 카드안내 = '페이스북 본문과 틱톡 첫 댓글은 이름 카드 줄로(docs/마케팅/기획장부/LAB.md 「이름 편의 첫 댓글」)';
const 걸림 = (bundle) => 검사.slotTimeFindings(bundle, 묶음.plates(bundle)).map((f) => `${f.level}:${f.code}:${f.where}`);
const 시각바꾸기 = (dir, 바꾸기) => {
  const f = path.join(dir, '게시', '준비.json');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const p of j.판) p.시각 = 바꾸기(p.시각);
  fs.writeFileSync(f, JSON.stringify(j, null, 2));
};
const 후보장부 = (dir, 후보) => {
  const f = path.join(dir, '손글씨이름_후보.json');
  fs.writeFileSync(f, JSON.stringify({ schema: 'synk-handwriting-name-queue/v1', 후보 }, null, 2));
  return f;
};

// ─────────────────────────────── 등록 ───────────────────────────────
test('틀.json 「다른틀」에 전용 편틀 접두 7종(공용 새편.js와 실사폴더꼴 1:1 동치)이 걸리고 기존 노래 · 퀴즈 · 예외는 그대로다', async () => {
  const { 실사폴더꼴 } = await 들이기(오팔린틀);
  const 틀 = 틀읽기();
  assert.equal(틀.다른틀.LAB_손글씨이름_, 'docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs');
  for (const 접두 of ['LAB_리벳', 'LAB_녹틴', 'LAB_PULSE_', 'LAB_윤슬_', 'LAB_노아_', 'LAB_시우_', 'LAB_오팔린']) {
    assert.equal(틀.다른틀[접두], 'docs/마케팅/LAB_오팔린틀/틀/새편.mjs', 접두);
  }
  assert.equal(틀.다른틀.LAB_노래_, 'docs/마케팅/LAB_노래틀/틀/새편.mjs');
  assert.equal(틀.다른틀.LAB_퀴즈_, 'docs/마케팅/LAB_퀴즈은행/틀/새편.mjs');
  assert.ok(틀.예외.LAB_몽골이름한글2_mn_20261207 && 틀.예외.LAB_오팔린인사_mn_20261207);
  assert.ok(다른틀찾기(틀, 'LAB_손글씨이름_아누진_mn_20261208'));
  // 기존 운영 편 이름 형식(LAB_리벳인사_...) 포함 공용 다른틀찾기와 실사폴더꼴이 1:1 동치(GA3)
  for (const 이름 of ['LAB_리벳인사_mn_20261213', 'LAB_리벳_억양_mn_20261210', 'LAB_녹틴인사_mn_20261213', 'LAB_녹틴_귀_mn_20261211', 'LAB_PULSE_인사_mn_20261212', 'LAB_윤슬_억양_mn_20261213', 'LAB_노아_귀_mn_20261214', 'LAB_시우_POV_mn_20261215', 'LAB_오팔린_억양_mn_20261209']) {
    assert.ok(다른틀찾기(틀, 이름), `틀.json 다른틀: ${이름}`);
    assert.ok(실사폴더꼴.test(이름), `실사폴더꼴: ${이름}`);
  }
  for (const 오탐 of ['LAB_윤슬기_mn_20261213', 'LAB_PULSEX_mn_20261213', 'lab_pulse_a_mn_20261213']) {
    assert.equal(다른틀찾기(틀, 오탐), null, `틀.json 오탐 차단: ${오탐}`);
    assert.equal(실사폴더꼴.test(오탐), false, `실사폴더꼴 오탐 차단: ${오탐}`);
  }
  for (const 세우는법 of Object.values(틀.다른틀)) assert.ok(fs.existsSync(path.join(REPO, 세우는법)), 세우는법);
  // 틀 원천에는 .gitignore · 글꼴을 두지 않는다(편을 세울 때 만든다 · docs/브랜드_폰트에서 복사)
  const 원천 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion');
  assert.equal(fs.existsSync(path.join(원천, '.gitignore')), false);
  assert.equal(fs.existsSync(path.join(원천, 'public', 'fonts')), false);
});

// ─────────────────────────────── 손글씨이름 ───────────────────────────────
test('손글씨이름 — --이름만 주면 한글 자동 변환 · 음절 분해, 미리 보기는 아무것도 쓰지 않는다', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손미리');
  const 편 = path.join(뿌리, 'LAB_손글씨이름_테물렌_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 이름: 'Тэмүүлэн', 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.한글, '테물렌');
  assert.deepEqual(r.음절, ['테', '물', '렌']);
  assert.equal(r.슬롯, '2026-12-09', '폴더 날짜 다음 날이 기본 칸');
  assert.equal(r.실행, false);
  assert.equal(fs.existsSync(편), false, '미리 보기는 폴더도 만들지 않는다');
  assert.ok(r.쓸것.includes('게시/준비.json') && r.쓸것.includes('remotion/src/name/config.ts'));
  // 엔진이 초성 19 · 중성 21 · 겹받침 · 아래 모음 + 받침 꼴을 모두 아니 렌더 전 확장 안내가 없다(GA3)
  assert.deepEqual(r.획, { 모르는자모: [], 없는꼴: [] });
  assert.ok(!r.남은일.some((x) => /엔진 확장/.test(x)));
  assert.deepEqual(r.덮어쓸것, []);
});

test('손글씨이름 — --실행: remotion 사본 · config 주입 · .gitignore · 글꼴 · 기획 · 대본 · 준비.json(09:00 4계정 + 텔레그램 빠진판)', async () => {
  const { 편세우기, 틀파일들 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손실행');
  const 편 = path.join(뿌리, 'LAB_손글씨이름_바트조리그_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 이름: 'Батзориг', 슬롯: '2026-12-10', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.한글, '바트조리그');
  assert.ok(r.남은일.includes(카드안내));
  for (const 안 of 틀파일들) assert.ok(fs.existsSync(path.join(편, 'remotion', ...안.split('/'))), 안);
  for (const 글꼴 of ['SUIT-Variable.woff2', 'InterTight-Medium.ttf', 'InterTight-SemiBold.ttf', 'InterTight-Bold.ttf', 'DMMono-Medium.ttf']) {
    assert.ok(fs.statSync(path.join(편, 'remotion', 'public', 'fonts', 글꼴)).size > 1000, 글꼴);
  }
  const 무시 = fs.readFileSync(path.join(편, 'remotion', '.gitignore'), 'utf8');
  assert.match(무시, /node_modules/);
  assert.match(무시, /out/);
  assert.equal(fs.existsSync(path.join(편, 'remotion', 'node_modules')), false, '부품 자리가 비었으면 잇지 않고 안내만');
  assert.ok(r.남은일.some((x) => /node_modules/.test(x) && /부품/.test(x)));
  const 설정 = fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
  assert.match(설정, /mongolian: 'Батзориг'/);
  assert.match(설정, /hangul: '바트조리그'/);
  assert.match(설정, /syllables: \['바', '트', '조', '리', '그'\]/);
  assert.match(설정, /slotDate: '2026-12-10'/);
  assert.match(설정, /hot: \[false, true, false, false, true\]/, '모음이 붙어 새로 생긴 음절(트 · 그)');
  // 원천 사본은 바이트 그대로
  const 원천 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion');
  for (const 안 of 틀파일들) assert.ok(fs.readFileSync(path.join(편, 'remotion', 안)).equals(fs.readFileSync(path.join(원천, 안))), 안);
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.match(기획, /Батзориг → 바트조리그/);
  assert.match(기획, /18~20초/);
  assert.match(fs.readFileSync(path.join(편, '검문', '대본_mn.txt'), 'utf8'), /바트조리그/);
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.equal(준비.브랜드, 'LAB');
  assert.equal(준비.형식, '손글씨이름');
  assert.equal(준비.슬롯, '2026-12-10');
  assert.equal(준비.상태, '제작 중');
  assert.deepEqual(준비.판.map((p) => p.계정), ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
  assert.deepEqual(판시각들(준비), Array(4).fill('2026-12-10T09:00:00+09:00'));
  assert.ok(준비.빠진판['lab-telegram']);
  assert.deepEqual(준비.손글씨이름, { 이름: 'Батзориг', 한글: '바트조리그', 음절: ['바', '트', '조', '리', '그'] });
  // 개인 경로가 들지 않는다(임시 폴더 밖 경로 꼴)
  assert.doesNotMatch(JSON.stringify(준비), /[A-Za-z]:\\|\/home\/|\/Users\/|tmp/);
});

test('손글씨이름 — 생성된 준비.json은 편형식판정 손글씨이름 · 09:00 칸 slotTimeFindings 통과(14:00으로 옮기면 slot-format-mismatch)', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 편 = path.join(임시('손관문'), 'LAB_손글씨이름_아미나_mn_20261208');
  편세우기({ 편폴더: 편, 이름: 'Амина', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const bundle = 묶음.load(편);
  assert.equal(이야기관문.편형식판정(bundle.name, bundle.prep), '손글씨이름');
  assert.equal(이야기관문.별칸형식(bundle.name, bundle.prep), '손글씨이름');
  assert.deepEqual(이야기관문.storyFindings(bundle), [], '손글씨이름 편은 이야기 짜임 관문 밖');
  assert.deepEqual(걸림(bundle), []);
  시각바꾸기(편, (t) => t.replace('T09:00', 'T14:00'));
  const 옮김 = 묶음.load(편);
  assert.ok(걸림(옮김).length === 4 && 걸림(옮김).every((x) => x.startsWith('고칠 것:slot-format-mismatch:')));
});

test('손글씨이름 — --한글을 주면 그 표기 · 음절, 한글이 아닌 표기는 멈춘다', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const r = 편세우기({ 편폴더: path.join(임시('손한글'), 'LAB_손글씨이름_x_mn_20261208'), 이름: 'Хулан', 한글: '쿨란', 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.한글, '쿨란');
  assert.deepEqual(r.음절, ['쿨', '란']);
  assert.match(r.출처, /직접/);
  assert.throws(() => 편세우기({ 편폴더: path.join(임시('손한글2'), 'LAB_손글씨이름_y_mn_20261208'), 이름: 'Хулан', 한글: 'hulan', 기준건너뜀: true }), 편틀오류);
});

test('손글씨이름 — 안전 필터: 유명인 · 정치인 · 연락처 · 메일 · 핸들 · 전체 이름 · 욕설은 생성 중단(파일 0개)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손안전');
  for (const 이름 of ['Путин', 'Чингис', 'BTS', '99112233', 'name@example.com', '@someone', 'Бат Дорж Болд', 'https://example.com']) {
    const 편 = path.join(뿌리, `LAB_손글씨이름_${Math.random().toString(36).slice(2, 8)}_mn_20261208`);
    assert.throws(() => 편세우기({ 편폴더: 편, 이름, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() }), (e) => e instanceof 편틀오류 && /안전 필터/.test(e.message), 이름);
    assert.equal(fs.existsSync(편), false, `${이름} — 아무것도 쓰지 않는다`);
  }
  // CLI도 끝 코드 1과 사유를 낸다
  const r = spawnSync(process.execPath, [손글씨틀, path.join(뿌리, 'LAB_손글씨이름_z_mn_20261208'), '--이름', 'Трамп', '--기준건너뜀', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).ok, false);
  assert.match(JSON.parse(r.stdout).사유, /안전 필터/);
  // 글 출력은 사유를 stderr로 낸다(CC6)
  const r1 = spawnSync(process.execPath, [손글씨틀, path.join(뿌리, 'LAB_손글씨이름_z_mn_20261208'), '--이름', 'Трамп', '--실행', '--기준건너뜀'], { encoding: 'utf8' });
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /멈춤: 안전 필터/);
  assert.equal(fs.existsSync(path.join(뿌리, 'LAB_손글씨이름_z_mn_20261208')), false);
});

test('손글씨이름 — 이미 있는 게시/준비.json은 --덮어쓰기 없이 덮지 않는다(미리 보기 · 실행 모두 멈춤, CLI 끝 코드 1)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 편 = path.join(임시('손덮기'), 'LAB_손글씨이름_노민_mn_20261208');
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  const 옛 = '{"브랜드":"LAB","상태":"완성"}\n';
  fs.writeFileSync(path.join(편, '게시', '준비.json'), 옛);
  for (const 실행 of [false, true]) assert.throws(() => 편세우기({ 편폴더: 편, 이름: 'Номин', 실행, 기준건너뜀: true, 잠금폴더: 시험잠금 }), 편틀오류);
  const r = spawnSync(process.execPath, [손글씨틀, 편, '--이름', 'Номин', '--실행', '--기준건너뜀'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /덮어쓰기/);
  assert.equal(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'), 옛);
  assert.equal(fs.existsSync(path.join(편, 'remotion')), false);
  // --덮어쓰기면 새로 쓴다
  편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 덮어쓰기: true, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).손글씨이름.한글, '노민');
});

test('손글씨이름 — --다음이름: 후보 장부 1순위(아직 안 만든 이름)를 가져오고, 세운 편은 다음 후보에서 빠진다', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손다음');
  const 마케팅 = path.join(뿌리, '마케팅');
  fs.mkdirSync(마케팅);
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'], 요청수: 7, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Номин', 한글: '노민', 음절: ['노', '민'], 요청수: 3, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Батбаяр', 한글: '바트바야르', 음절: ['바', '트', '바', '야', '르'], 요청수: 20, 첫요청일: '2026-12-07', 최근요청일: '2026-12-08', 제작됨: true },
  ]);
  const 편 = path.join(마케팅, 'LAB_손글씨이름_훌란_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.이름, 'Хулан');
  assert.equal(r.한글, '훌란');
  assert.match(r.출처, /후보 장부 1순위/);
  assert.ok(수집.제작된이름들(마케팅).has('Хулан'), '세운 편(준비.json 손글씨이름 · config.ts mongolian)을 제작됨으로 읽는다');
  assert.deepEqual(수집.다음후보({ 수: 3, 후보파일: 장부, 마케팅폴더: 마케팅 }).map((x) => x.이름), ['Номин']);
  // 다음 편은 2순위
  const r2 = 편세우기({ 편폴더: path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261209'), 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r2.이름, 'Номин');
  // 후보가 바닥나면 멈춘다
  const 빈 = 후보장부(임시('손빈'), []);
  assert.throws(() => 편세우기({ 편폴더: path.join(뿌리, 'LAB_손글씨이름_q_mn_20261208'), 다음이름: true, 후보파일: 빈, 마케팅폴더: 마케팅, 기준건너뜀: true }), 편틀오류);
});

test('손글씨이름 — 설정글은 따옴표를 이스케이프하고, 몽골어 음절 묶음 초안을 낸다', async () => {
  const { 설정글, 몽골음절 } = await 들이기(손글씨틀);
  assert.deepEqual(몽골음절('Батбаяр'), ['Бат', 'ба', 'яр']);
  assert.deepEqual(몽골음절('Бат-Эрдэнэ'), ['Бат', 'Эр', 'дэ', 'нэ']);
  const 글 = 설정글({ mongolian: "O'Neil", hangul: '오닐', syllables: ['오', '닐'], slotDate: '2026-12-08' });
  assert.match(글, /mongolian: 'O\\'Neil'/);
});

// ─────────────────────────────── PULSE 실사(현역 10인) ───────────────────────────────
const 실사편 = (마케팅, 이름, prep) => {
  fs.mkdirSync(path.join(마케팅, 이름, '게시'), { recursive: true });
  if (prep) fs.writeFileSync(path.join(마케팅, 이름, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 형식: 'PULSE실사', ...prep }));
};

test('PULSE 실사 — 다음멤버고르기 · 다음포맷고르기: 현역 10인 교차 순환(팀 연속 0), 정본 catalog.json 일치, 은퇴 6인 배제', async () => {
  const { 다음멤버고르기, 다음포맷고르기, 멤버들, 포맷들, 캐스팅 } = await 들이기(오팔린틀);
  const { 멤버색, 멤버로마자, 멤버팀 } = await 들이기(엔드카드틀);
  assert.deepEqual([...멤버들], ['카린', '태혁', '레아', '카일', '루이', '제이든', '윤슬', '도하', '노아', '시우']);
  for (const 은퇴 of ['세린', '미아', '소이', '재윤', '유찬', '보니']) assert.equal(멤버들.includes(은퇴), false, `${은퇴}은 은퇴 모델`);
  // 5곳 명단 키 일치 · 고유 배지색 · 정본 catalog.json(현역 2팀 8명+솔로 2인) 대조
  const 정렬 = (a) => [...a].sort();
  assert.deepEqual(정렬(Object.keys(캐스팅)), 정렬(멤버들));
  assert.deepEqual(정렬(Object.keys(멤버색).filter((k) => k !== '전원')), 정렬(멤버들));
  assert.deepEqual(정렬(Object.keys(멤버로마자).filter((k) => k !== '전원')), 정렬(멤버들));
  assert.deepEqual(정렬(Object.keys(멤버팀).filter((k) => k !== '전원')), 정렬(멤버들));
  assert.equal(new Set(멤버들.map((m) => 멤버색[m])).size, 10, '10인 배지색이 모두 고유하다');
  const catalog = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'catalog.json'), 'utf8'));
  const roster = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'roster-v2.json'), 'utf8'));
  const byCode = new Map(roster.models.map((m) => [m.code, m]));
  const 정본맵 = new Map([
    ...catalog.groups.flatMap((g) => g.members.map((m) => [m.code, { 팀: g.id, 엔드팀: g.id }])),
    ...catalog.solos.map((s) => [s.code, { 팀: '전속 솔로', 엔드팀: 'PULSE' }]),
  ]);
  assert.equal(정본맵.size, 10);
  // 10인 전원 이름 ↔ 코드 ↔ 팀 ↔ 성별 ↔ 히어로 파일명 ↔ 엔드카드 멤버팀 1:1 전수 일치(CA4)
  for (const 이름 of 멤버들) {
    const c = 캐스팅[이름];
    const r = byCode.get(c.코드);
    const g = 정본맵.get(c.코드);
    assert.ok(r && g, `${이름}(${c.코드}) 정본 존재`);
    assert.equal(r.name, 이름, `${c.코드} 이름 일치`);
    assert.equal(c.팀, g.팀, `${이름} 팀 일치`);
    assert.equal(멤버팀[이름], g.엔드팀, `${이름} 엔드카드 팀 일치`);
    assert.equal(c.성별, r.gender, `${이름} 성별 일치`);
    assert.equal(c.사진, path.basename(r.hero), `${이름} 히어로 파일명 일치`);
  }
  assert.deepEqual([...포맷들], ['한단어억양', '현지어인사', '교과서vs진짜POV', '귀테스트', 'K팝드라마속뜻']);
  assert.equal(다음멤버고르기([]), '카린');
  assert.equal(다음멤버고르기([{ 멤버: null }]), '카린', '전원(첫 인사) 편만 있으면 카린부터');
  assert.equal(다음멤버고르기([{ 멤버: '시우' }]), '카린', '끝(시우)에서 처음(카린)으로 돈다');
  assert.equal(다음멤버고르기([{ 멤버: '레아' }, { 멤버: null }]), '카일', '전원 편은 건너 마지막 1인 편의 다음');
  // 30일을 시뮬레이션 — 연속 0, 같은 아이돌 팀(RIVET/NOCTIN) 연속 0, 현역 10인 균등(3번씩), 포맷 균등(최대 - 최소 ≤ 1)
  const 앞 = [{ 멤버: null, 포맷: '현지어인사' }];
  for (let i = 0; i < 30; i++) {
    const 멤버 = 다음멤버고르기(앞), 포맷 = 다음포맷고르기(앞);
    const 직전 = 앞[앞.length - 1];
    assert.notEqual(멤버, 직전.멤버);
    if (직전.멤버 && 캐스팅[직전.멤버].팀 !== '전속 솔로') assert.notEqual(캐스팅[멤버].팀, 캐스팅[직전.멤버].팀, `팀 연속 방지: ${직전.멤버} → ${멤버}`);
    assert.notEqual(포맷, 직전.포맷);
    앞.push({ 멤버, 포맷 });
  }
  const 셈 = (k) => 앞.slice(1).reduce((m, x) => m.set(x[k], (m.get(x[k]) || 0) + 1), new Map());
  assert.deepEqual([...셈('멤버').values()], Array(10).fill(3));
  const 포맷셈 = [...셈('포맷').values()].concat();
  const 전체 = 포맷들.map((f) => (셈('포맷').get(f) || 0) + (f === '현지어인사' ? 1 : 0));
  assert.ok(Math.max(...전체) - Math.min(...전체) <= 1, `포맷 고르게: ${전체}`);
  assert.equal(포맷셈.length, 5);
  // 직전 포맷만 빼고 가장 덜 쓴 것(같으면 목록 차례)
  assert.equal(다음포맷고르기([{ 포맷: '현지어인사' }]), '한단어억양');
  assert.equal(다음포맷고르기([{ 포맷: '한단어억양' }, { 포맷: '현지어인사' }]), '교과서vs진짜POV');
});

test('PULSE 실사 — 편세우기가 현역 팀 · 솔로 + 옛 오팔린 폴더를 날짜 차례로 읽어 순번을 정하고 비실사 형식 제외 · 불일치 경고 · 은퇴 6인 거절', async () => {
  const { 편세우기, 실사편목록, 오팔린편목록 } = await 들이기(오팔린틀);
  assert.equal(실사편목록, 오팔린편목록, '하위 호환 별칭 유지');
  const 마케팅 = 임시('오순번');
  실사편(마케팅, 'LAB_오팔린인사_mn_20261207', { 형식: '오팔린실사', 슬롯: '2026-12-08', 오팔린포맷: '현지어인사' });
  실사편(마케팅, 'LAB_녹틴_귀_mn_20261209', { 슬롯: '2026-12-10', 출연멤버: '태혁', 실사포맷: '귀테스트' });
  실사편(마케팅, 'LAB_리벳_억양_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '카린', 실사포맷: '한단어억양' });
  실사편(마케팅, 'LAB_리벳_미래_mn_20261230', { 슬롯: '2026-12-31', 출연멤버: '레아', 실사포맷: 'K팝드라마속뜻' });
  // 비실사 형식(노래 · 돌림.형식 이야기)은 폴더 접두가 같아도 실사 순번 · 같은날 차단에서 제외(GA2)
  실사편(마케팅, 'LAB_리벳_노래시험_mn_20261210', { 형식: '노래', 슬롯: '2026-12-11', 출연멤버: '카린' });
  실사편(마케팅, 'LAB_리벳_이야기시험_mn_20261210', { 형식: undefined, 돌림: { 형식: '이야기' }, 슬롯: '2026-12-11' });
  // { 형식: '실사', 포맷: '오팔린실사' } 레거시 조합 및 LAB_OPALIN_ · LAB_PULSE실사_ 폴더도 편형식판정과 단일 기준으로 실사 편으로 잡힌다(GA2 · r2 GA1/GA4)
  실사편(마케팅, 'LAB_리벳_레거시실사_mn_20261206', { 형식: '실사', 포맷: '오팔린실사', 슬롯: '2026-12-07', 출연멤버: '보니' });
  실사편(마케팅, 'LAB_OPALIN_hello_mn_20261205', { 형식: '오팔린실사', 슬롯: '2026-12-06' });
  실사편(마케팅, 'LAB_PULSE실사_test_mn_20261204', { 형식: 'PULSE실사', 슬롯: '2026-12-05' });
  // 경계 음성 테스트(비실사 형식의 LAB_윤슬기 · LAB_PULSEX)는 편형식판정이 실사가 아니므로 순번에서 제외된다
  실사편(마케팅, 'LAB_윤슬기_오탐_mn_20261208', { 형식: undefined, 슬롯: '2026-12-11', 출연멤버: '윤슬' });
  실사편(마케팅, 'LAB_PULSEX_오탐_mn_20261208', { 형식: undefined, 슬롯: '2026-12-11', 출연멤버: '노아' });
  fs.mkdirSync(path.join(마케팅, 'LAB_오팔린틀', '틀'), { recursive: true });
  assert.deepEqual(실사편목록(마케팅).map((x) => x.이름), ['LAB_PULSE실사_test_mn_20261204', 'LAB_OPALIN_hello_mn_20261205', 'LAB_리벳_레거시실사_mn_20261206', 'LAB_오팔린인사_mn_20261207', 'LAB_리벳_억양_mn_20261208', 'LAB_녹틴_귀_mn_20261209', 'LAB_리벳_미래_mn_20261230']);
  // r2 GA1 재현: LAB_OPALIN_ 편과 같은 슬롯(2026-12-06)에는 중복 편을 허용하지 않는다
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_PULSE_중복_mn_20261205'), 슬롯: '2026-12-06', 마케팅폴더: 마케팅, 기준건너뜀: true }), /같은 슬롯\(2026-12-06 14:00\)/);
  // r3 GA1 재현: 준비.json이 없는 소문자 lab_pulse_ 폴더는 게시 전 관문과 같이 LAB 대상에서 제외되어 같은 슬롯을 막지 않는다
  fs.mkdirSync(path.join(마케팅, 'lab_pulse_a_mn_20261213'), { recursive: true });
  assert.equal(실사편목록(마케팅).some((x) => x.이름 === 'lab_pulse_a_mn_20261213'), false);
  const r소문자무시 = 편세우기({ 편폴더: path.join(마케팅, 'LAB_PULSE_소문자통과_mn_20261212'), 슬롯: '2026-12-13', 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.equal(r소문자무시.슬롯, '2026-12-13');
  // r3 GA2 재현: LAB_로 시작하지만 권장 접두가 아닌 LAB_OPALIN_ 편은 순번 누락이 아니라 전용 틀 자동 분기 경고만 낸다
  const r비권장접두 = 편세우기({ 편폴더: path.join(마케팅, 'LAB_OPALIN_hello_mn_20261214'), 슬롯: '2026-12-15', 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.ok(r비권장접두.경고.some((x) => /전용 틀 자동 분기/.test(x)) && !r비권장접두.경고.some((x) => /순번/.test(x)));
  const r = 편세우기({ 편폴더: path.join(마케팅, 'LAB_PULSE_다음_mn_20261210'), 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.equal(r.슬롯, '2026-12-11');
  assert.equal(r.직전.이름, 'LAB_녹틴_귀_mn_20261209', '미래 칸 편은 직전이 아니다');
  assert.equal(r.다음.이름, 'LAB_리벳_미래_mn_20261230', '슬롯보다 늦은 가장 이른 편이 다음 편');
  assert.equal(r.멤버, '노아', '앞뒤 두 그룹을 피해서 첫 번째 솔로 노아를 고른다(GA5 · CA3)');
  assert.equal(r.포맷, '교과서vs진짜POV', '귀테스트(직전)를 빼고 안 쓴 포맷 중 목록 차례');
  assert.deepEqual(r.경고, [], '중립 접두 LAB_PULSE_는 불일치 경고 없음');
  assert.deepEqual(r.남은일.filter((x) => /이틀 연속/.test(x)), []);
  // 기존 윤슬 전용 폴더와 현역 솔로 두 명은 이름이 일치하는 멤버로 배정한다.
  for (const 이름 of ['윤슬','시우','노아']) {
    const rSolo = 편세우기({ 편폴더: path.join(마케팅, 'LAB_' + 이름 + '_자동_mn_20261210'), 마케팅폴더: 마케팅, 기준건너뜀: true });
    assert.equal(rSolo.멤버, 이름);
    assert.deepEqual(rSolo.경고, []);
  }
  const rTeam = 편세우기({ 편폴더: path.join(마케팅, 'LAB_리벳_자동_mn_20261210'), 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.equal(rTeam.멤버, '루이', 'RIVET 직전 카린 다음 레아는 다음 편과 겹치니 루이 자동 배정');
  assert.deepEqual(rTeam.경고, []);
  // 폴더 접두(리벳)와 명시 멤버(NOCTIN 태혁)가 어긋나면 경고
  const rMismatch = 편세우기({ 편폴더: path.join(마케팅, 'LAB_리벳_어긋남_mn_20261210'), 멤버: '태혁', 포맷: '귀테스트', 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.ok(rMismatch.경고.some((x) => /폴더 접두/.test(x) && /RIVET/.test(x) && /태혁/.test(x)));
  assert.ok(rMismatch.남은일.some((x) => /같은 멤버 태혁/.test(x)) && rMismatch.남은일.some((x) => /같은 포맷 귀테스트/.test(x)));
  for (const 거절 of ['누구', '세린', '미아', '소이', '재윤', '유찬', '보니']) {
    assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_PULSE_x_mn_20261210'), 멤버: 거절, 마케팅폴더: 마케팅 }), /--멤버/, 거절);
  }
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_PULSE_x_mn_20261210'), 포맷: '없는포맷', 마케팅폴더: 마케팅 }), /--포맷/);
});

test('PULSE 실사 — --실행: 기획(18~24초 · 5~7컷 칸표 · 받침 조사 · 은퇴 이력 표기) · 준비.json(PULSE실사 · 14:00 · 실사포맷) · 성별 지시문 · 팀 엔드카드 · 대본', async () => {
  const { 편세우기 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오실행');
  실사편(마케팅, 'LAB_오팔린인사_mn_20261207', { 형식: '오팔린실사', 슬롯: '2026-12-08', 출연멤버: '세린', 오팔린포맷: '현지어인사' });
  const 편 = path.join(마케팅, 'LAB_리벳_다음_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 주제: '「진짜?」 네 가지 억양', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.equal(r.멤버, '카린');
  assert.equal(r.포맷, '한단어억양');
  assert.ok(r.칸표.줄.length >= 5 && r.칸표.줄.length <= 7);
  assert.ok(r.칸표.총 >= 18 && r.칸표.총 <= 24, `${r.칸표.총}초`);
  for (const k of r.칸표.줄) {
    assert.ok(fs.statSync(path.join(편, '이미지지시문', `${k.컷}.txt`)).size > 100);
    assert.ok(fs.statSync(path.join(편, '영상지시문', `${k.컷}.txt`)).size > 100);
  }
  const 첫그림 = fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8');
  assert.match(첫그림, /One young adult woman matching the PULSE casting reference F12 \(F12_karin_lux_hero\.png\)/);
  assert.doesNotMatch(첫그림, /RIVET/, '이미지 프롬프트에 팀명 소품 오해 단어 없음');
  assert.match(첫그림, /카린이 카메라를 보고/);
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.match(기획, /## 칸표\(PULSE실사/);
  assert.match(기획, /세린\(은퇴\)/, '직전 은퇴 멤버 이력이 전원으로 왜곡되지 않고 보존된다');
  // 비은퇴 문자열('전원')은 '(은퇴)'가 붙지 않는다(A1 · CA1)
  const 마케팅전원 = 임시('오전원');
  실사편(마케팅전원, 'LAB_녹틴인사_mn_20261207', { 형식: 'PULSE실사', 슬롯: '2026-12-08', 출연멤버: '전원', 실사포맷: '현지어인사' });
  const 편전원 = path.join(마케팅전원, 'LAB_PULSE_뒤_mn_20261208');
  편세우기({ 편폴더: 편전원, 마케팅폴더: 마케팅전원, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const 기획전원 = fs.readFileSync(path.join(편전원, '기획.md'), 'utf8');
  assert.doesNotMatch(기획전원, /전원\(은퇴\)/);
  assert.match(기획전원, /LAB_녹틴인사_mn_20261207\(전원 · 현지어인사\)/);
  assert.match(기획, /F12/);
  assert.match(기획, /입모양검사\.py/);
  assert.match(기획, /마감레일\.mjs .*--음량마감 --입모양 --학습갱신/);
  assert.match(기획, /에셋\/pulse_endcard\.svg/);
  assert.doesNotMatch(기획, /[A-Za-z]:[\\/]|\/home\//, '캐스팅 사진은 코드 · 파일 이름만');
  // 칸표 길이를 LAB이야기관문이 읽는다(권장 상한 26초 안)
  const { 칸표 } = 이야기관문.기획읽기(기획);
  assert.equal(칸표.칸.length, r.칸표.줄.length);
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.equal(준비.브랜드, 'LAB');
  assert.equal(준비.형식, 'PULSE실사');
  assert.equal(준비.실사포맷, '한단어억양');
  assert.equal(준비.출연멤버, '카린');
  assert.equal(준비.슬롯, '2026-12-09');
  assert.match(준비.제목, /^RIVET 카린/);
  assert.deepEqual(준비.판.map((p) => p.계정), ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
  assert.deepEqual(판시각들(준비), Array(4).fill('2026-12-09T14:00:00+09:00'));
  const 카드 = fs.readFileSync(path.join(편, '에셋', 'pulse_endcard.svg'), 'utf8');
  assert.match(카드, /SYNK LAB × RIVET/);
  assert.match(카드, />카린</);
  assert.match(카드, /KARIN/);
  // 남성 멤버(NOCTIN 태혁) · 전속 솔로(노아) 실행 — 이미지/영상 지시문 성별 누수(woman/she/her) 0건 · 워드마크 · 받침 조사 검증
  const 편남 = path.join(마케팅, 'LAB_녹틴_태혁_mn_20261209');
  편세우기({ 편폴더: 편남, 멤버: '태혁', 포맷: '귀테스트', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const 남그림 = fs.readFileSync(path.join(편남, '이미지지시문', 'C01.txt'), 'utf8');
  const 남영상 = fs.readFileSync(path.join(편남, '영상지시문', 'C01.txt'), 'utf8');
  assert.match(남그림, /One young adult man matching the PULSE casting reference M11 \(M11_taehyuk_lux_hero\.png\)/);
  assert.doesNotMatch(남그림, /\b(woman|she|her)\b/i);
  assert.doesNotMatch(남영상, /\b(woman|she|her)\b/i);
  assert.match(남그림, /태혁이 「3초 귀 테스트!」/);
  assert.match(fs.readFileSync(path.join(편남, '에셋', 'pulse_endcard.svg'), 'utf8'), /SYNK LAB × NOCTIN/);
  const 편솔로 = path.join(마케팅, 'LAB_노아_인사_mn_20261210');
  편세우기({ 편폴더: 편솔로, 멤버: '노아', 포맷: '현지어인사', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const 솔로그림 = fs.readFileSync(path.join(편솔로, '이미지지시문', 'C01.txt'), 'utf8');
  assert.match(솔로그림, /One young adult man matching the PULSE casting reference M07 \(M07_noah_hero_1\.png\)/);
  assert.match(솔로그림, /노아가 서울 햇살 아래/);
  assert.match(fs.readFileSync(path.join(편솔로, '에셋', 'pulse_endcard.svg'), 'utf8'), /SYNK LAB × PULSE/);
  // 몽골어 판 언어(12-08) — 캡션 속 한국어 예시 낱말이 relative-date에 오탐 걸리지 않게
  assert.deepEqual(준비.판.map((p) => p.언어), ['mn', 'mn', 'mn', undefined]);
  // 12fps 끊김 차단 · 48fps 광학 흐름 · 박스 없는 자막 · 댓글 참여 체크리스트(12-08)
  assert.match(기획, /trim=start_frame=<시작>:end_frame=<끝>,setpts=N\/\(24\*TB\)/);
  assert.match(기획, /trim=start_frame=24:end_frame=72,setpts=N\/\(24\*TB\)/);
  assert.match(기획, /-fps_mode cfr -r 24/);
  assert.match(기획, /48fps 광학 흐름/);
  assert.match(기획, /박스 없는 에디토리얼 자막/);
  assert.match(기획, /댓글 참여/);
  assert.match(기획, /가치 훅/);
  assert.match(기획, /frame-stutter/);
  assert.match(fs.readFileSync(path.join(편, '검문', '대본_mn.txt'), 'utf8'), /가치 훅/);
  assert.ok(fs.existsSync(path.join(편, '검문', '대본_mn.txt')));
  // 덮어쓰기 막기
  assert.throws(() => 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true }), /덮어쓰기/);
  const r2 = spawnSync(process.execPath, [오팔린틀, 편, '--마케팅폴더', 마케팅, '--실행', '--기준건너뜀'], { encoding: 'utf8' });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /멈춤: .*덮어쓰기/); // 사유까지 본다(CC6)
});

test('PULSE 실사 — 생성된 준비.json은 PULSE실사 · 포맷of · 14:00 slotTimeFindings를 지난다(09:00으로 옮기면 slot-format-mismatch)', async () => {
  const { 편세우기 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오관문');
  실사편(마케팅, 'LAB_오팔린인사_mn_20261207', { 형식: '오팔린실사', 슬롯: '2026-12-08', 오팔린포맷: '현지어인사' });
  fs.mkdirSync(path.join(마케팅, 'LAB_오팔린틀', '틀'), { recursive: true });
  const 편 = path.join(마케팅, 'LAB_리벳_다음_mn_20261208');
  편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const bundle = 묶음.load(편);
  assert.equal(이야기관문.편형식판정(bundle.name, bundle.prep), 'PULSE실사');
  assert.equal(포맷of(bundle.name, bundle.prep), '한단어억양');
  assert.deepEqual(이야기관문.storyFindings(bundle).filter((f) => f.level === '고칠 것'), []);
  assert.deepEqual(걸림(bundle), []);
  시각바꾸기(편, (t) => t.replace('T14:00', 'T09:00'));
  const 옮김 = 묶음.load(편);
  assert.ok(걸림(옮김).length === 4 && 걸림(옮김).every((x) => x.startsWith('고칠 것:slot-format-mismatch:')));
});

test('PULSE 엔드카드 — 1080×1920 SVG · 팀별 워드마크(RIVET/NOCTIN/PULSE) · 멤버 · 포맷 · 몽골어 CTA, XML 특수문자 다섯 모두 이스케이프', async () => {
  const { 엔드카드SVG, xml이스케이프, 엔드카드쓰기, 안전선 } = await 들이기(엔드카드틀);
  assert.equal(xml이스케이프(`a&b<c>d"e'f\u0001`), 'a&amp;b&lt;c&gt;d&quot;e&apos;f');
  const 글 = 엔드카드SVG({ 멤버: '카린', 포맷: 'K팝드라마속뜻', CTA: `Tom & "Jerry" <script>alert('x')</script>` });
  assert.match(글, /viewBox="0 0 1080 1920"/);
  assert.match(글, /width="1080" height="1920"/);
  assert.match(글, /SYNK LAB × RIVET/);
  assert.match(글, />카린</);
  assert.match(글, /KARIN/);
  assert.match(글, /K-pop · K-drama/);
  // NOCTIN · 전속 솔로(PULSE) · 전원 워드마크 구분 + 공백 정규화 + 은퇴(한글/로마자) · 미등록 · 프로토타입 키 fail-closed 차단(A2 · GA4)
  assert.match(엔드카드SVG({ 멤버: '도하', 포맷: '귀테스트' }), /SYNK LAB × NOCTIN[\s\S]*>도하<[\s\S]*DOHA/);
  assert.match(엔드카드SVG({ 멤버: ' 레아 ', 포맷: '귀테스트' }), /SYNK LAB × RIVET[\s\S]*>레아<[\s\S]*REA/);
  assert.match(엔드카드SVG({ 멤버: '윤슬', 포맷: '현지어인사' }), /SYNK LAB × RIVET[\s\S]*>윤슬<[\s\S]*YUNSEUL/);
  assert.match(엔드카드SVG({ 멤버: '전원', 포맷: '현지어인사' }), /SYNK LAB × PULSE[\s\S]*PULSE/);
  for (const 은퇴 of ['세린', '세린 ', ' SERIN ', '미아', 'mia', '소이', 'SOYI', '재윤', '유찬', '보니', 'BONI', 'BONNIE']) {
    assert.throws(() => 엔드카드SVG({ 멤버: 은퇴, 포맷: '귀테스트' }), /은퇴한 모델/, 은퇴);
  }
  for (const 비허용 of ['태현', 'toString', 'constructor', '__proto__', '   ']) {
    assert.throws(() => 엔드카드SVG({ 멤버: 비허용, 포맷: '귀테스트' }), /지원하지 않는 멤버/, 비허용);
  }
  // 긴 CTA는 두 줄로 나뉘어도(GA13) 줄마다 이스케이프된다
  assert.match(글, /Tom &amp; &quot;Jerry&quot;/);
  assert.match(글, /&lt;script&gt;alert\(&apos;x&apos;\)&lt;\/script&gt;/);
  assert.doesNotMatch(글, /<script/);
  // 잘 짜인 XML — 텍스트 안에 날 & · < 가 남지 않는다
  for (const m of 글.matchAll(/>([^<]*)</g)) assert.doesNotMatch(m[1], /&(?!amp;|lt;|gt;|quot;|apos;)|</);
  // 글 기준선은 안전선 안(위 150 · 아래 320)
  for (const m of 글.matchAll(/<text [^>]*y="(\d+)"/g)) assert.ok(Number(m[1]) >= 안전선.위 && Number(m[1]) <= 1920 - 안전선.아래, m[0]);
  // 에펙_조립 계획에 바로 넣는 .svg 파일
  const f = path.join(임시('엔드'), '에셋', 'pulse_endcard.svg');
  const r = 엔드카드쓰기(f, { 멤버: '시우', 포맷: '귀테스트' });
  assert.ok(r.바이트 > 1000);
  assert.match(fs.readFileSync(f, 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['pulse_endcard.svg'], '임시 파일이 남지 않는다');
});

// ─────────────────────────────── 2026-12-07 교차 검수 보완 ───────────────────────────────
test('손글씨이름 획점검 — 정본사전 전체 · 모든 한글 음절(초성 19 · 중성 21 · 겹받침 11 · 아래/섞인 모음 + 받침)이 0건이다(GA3)', async () => {
  const { 획점검, 키릴조각 } = await 들이기(손글씨틀);
  const { 정본사전 } = require('../tools/lib/몽골이름한글.js');
  const 표기들 = Object.values(정본사전).flatMap((v) => (Array.isArray(v) ? v : [v]));
  assert.ok(Object.keys(정본사전).length >= 75, `정본사전 ${Object.keys(정본사전).length}종`);
  for (const 한글 of 표기들) assert.deepEqual(획점검([...한글]), { 모르는자모: [], 없는꼴: [] }, 한글);
  const 전부 = Array.from({ length: 11172 }, (_, i) => String.fromCharCode(0xac00 + i));
  assert.deepEqual(획점검(전부), { 모르는자모: [], 없는꼴: [] });
  // 엔진이 모르는 꼴이면 그대로 알린다(옛 엔진 글로 시험)
  const 획 = '[{ pts: [[0.1, 0.1], [0.9, 0.9]] }]';
  const 옛엔진 = `const JAMO: Record<string, Stroke[]> = {\n  ㄱ: ${획},\n  ㅏ: ${획},\n};\nthrow new Error('아래 모음 + 받침 꼴은 아직 없다');`;
  assert.deepEqual(획점검(['각', '곡', '닭'], { 엔진글: 옛엔진 }), { 모르는자모: ['ㄷ', 'ㄺ', 'ㅗ'], 없는꼴: ['곡'] });
  // 겹받침은 CLUSTER 표가 있으면 두 자음으로 본다
  const 겹엔진 = `const JAMO: Record<string, Stroke[]> = {\n  ㄷ: ${획},\n  ㅏ: ${획},\n  ㄹ: ${획},\n  ㄱ: ${획},\n};\nconst CLUSTER: Record<string, [string, string]> = {\n  ㄺ: ['ㄹ', 'ㄱ'],\n};`;
  assert.deepEqual(획점검(['닭'], { 엔진글: 겹엔진 }), { 모르는자모: [], 없는꼴: [] });
  // GC18 — 겹받침을 이루는 자음에 획이 하나도 없으면(「ㄱ: []」) 아는 자모로 치지 않는다
  const 빈획엔진 = 겹엔진.replace(`ㄱ: ${획}`, 'ㄱ: []');
  assert.deepEqual(획점검(['닭'], { 엔진글: 빈획엔진 }), { 모르는자모: ['ㄱ'], 없는꼴: [] });
  // 실제 엔진 — 겹받침 11종을 이루는 자음마다 실제 획(pts)이 1개 이상 있다
  const 진짜 = fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'film', 'hangul.ts'), 'utf8');
  const JAMO글 = /const JAMO[^{]*\{([\s\S]*?)\n\};/.exec(진짜)[1];
  const 겹들 = [.../const CLUSTER[^{]*\{([\s\S]*?)\n\};/.exec(진짜)[1].matchAll(/^\s{2}([ㄱ-ㅣ]):\s*\['([ㄱ-ㅣ])',\s*'([ㄱ-ㅣ])'\]/gm)];
  assert.equal(겹들.length, 11);
  const 자음획수 = (k) => { const 시작 = JAMO글.search(new RegExp(`^\\s{2}${k}:`, 'm')); assert.ok(시작 >= 0, k); const 뒤 = JAMO글.slice(시작 + 3); const 끝 = 뒤.search(/^\s{2}[ㄱ-ㅣ]:/m); return ((끝 < 0 ? 뒤 : 뒤.slice(0, 끝)).match(/pts:/g) || []).length; };
  for (const [, 겹, a, b] of 겹들) for (const k of [a, b]) assert.ok(자음획수(k) >= 1, `${겹} → ${k} 획 0개`);
  // 키릴 조각 초안(GA12) — 한글 음절 수와 같은 길이
  assert.deepEqual(키릴조각('Батбаяр', ['바', '트', '바', '야', '르']), ['ба', 'т', 'ба', 'я', 'р']);
  assert.deepEqual(키릴조각('Батзориг', [...'바트조리그']), ['ба', 'т', 'зо', 'ри', 'г']);
  // ㄹ을 받침과 첫소리로 두 번 적는 자리는 л을 두 조각에 모두 보인다(2026-12-22)
  assert.deepEqual(키릴조각('Тэмүүлэн', [...'테물렌']), ['тэ', 'мүүл', 'лэн']);
  assert.equal(키릴조각('Ан', [...'아누진']).length, 3, '조각이 모자라면 한글 음절로 채운다');
});

test('손글씨이름 — config.ts pieces를 채우고, 정적 자산은 첫 편 public/에서 복사(없으면 빠진 목록) · 기획에 자산 목록과 자리를 적는다(GA4 · CA1 · GA12)', async () => {
  const { 편세우기, 정적자산 } = await 들이기(손글씨틀);
  const 원 = 임시('자산원');
  for (const 안 of 정적자산.slice(0, 3)) { fs.mkdirSync(path.dirname(path.join(원, 안)), { recursive: true }); fs.writeFileSync(path.join(원, 안), `가짜 ${안}`); }
  const 편 = path.join(임시('손자산'), 'LAB_손글씨이름_바트바야르_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 이름: 'Батбаяр', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), 자산원천: 원 });
  for (const 안 of 정적자산.slice(0, 3)) assert.equal(fs.readFileSync(path.join(편, 'remotion', 'public', 안), 'utf8'), `가짜 ${안}`);
  assert.deepEqual(r.빠진자산, 정적자산.slice(3));
  assert.ok(r.남은일.some((x) => /정적 자산이 없다/.test(x) && x.includes('sfx_cc0/chime.wav')));
  const 설정 = fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
  assert.match(설정, /pieces: \['ба', 'т', 'ба', 'я', 'р'\]/);
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  for (const 안 of [...정적자산, 'vo/pick/s1.wav', 'vo/pick/s5.wav', 'vo/pick/full.wav', 'vo_mn/mn_hook.wav', 'vo_mn/mn_rule.wav', 'vo_mn/mn_cta.wav']) assert.ok(기획.includes(안), 안);
  assert.match(기획, /LAB_몽골이름한글2_mn_20261207\/remotion\/public/);
});

test('손글씨이름 — 준비.json 말고 다른 파일이 있어도 --덮어쓰기 없이 덮지 않는다(미리 보기 덮어쓸것 · 실행 멈춤, 파일 그대로)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 편 = path.join(임시('손덮기2'), 'LAB_손글씨이름_노민_mn_20261208');
  const 설정 = path.join(편, 'remotion', 'src', 'name', 'config.ts');
  fs.mkdirSync(path.dirname(설정), { recursive: true });
  fs.writeFileSync(설정, '// 손으로 고친 vo 실측\n');
  fs.writeFileSync(path.join(편, '기획.md'), '# 손으로 쓴 기획\n');
  const 미리 = 편세우기({ 편폴더: 편, 이름: 'Номин', 기준건너뜀: true, 부품자리: 부품없음() });
  assert.deepEqual(미리.덮어쓸것.sort(), ['remotion/src/name/config.ts', '기획.md'].sort());
  assert.throws(() => 편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() }), (e) => e instanceof 편틀오류 && /덮어쓰기/.test(e.message));
  assert.equal(fs.readFileSync(설정, 'utf8'), '// 손으로 고친 vo 실측\n');
  assert.equal(fs.existsSync(path.join(편, '게시', '준비.json')), false, '하나도 쓰지 않는다');
  편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 덮어쓰기: true, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.match(fs.readFileSync(설정, 'utf8'), /mongolian: 'Номин'/);
});

test('두 편틀 — 없는 달력 날짜(--슬롯 · 폴더 날짜)는 바로 거절하고, 이름 꼴이 다른 폴더는 경고한다(GA6 · CA3)', async () => {
  const 손 = await 들이기(손글씨틀);
  const 오 = await 들이기(오팔린틀);
  const 뿌리 = 임시('달력');
  assert.equal(손.달력날짜인가('2026-02-28'), true);
  assert.equal(손.달력날짜인가('2026-02-30'), false);
  assert.equal(오.달력날짜인가('2028-02-29'), true);
  assert.equal(오.달력날짜인가('2026-13-01'), false);
  assert.throws(() => 손.편세우기({ 편폴더: path.join(뿌리, 'LAB_손글씨이름_a_mn_20261208'), 이름: 'Номин', 슬롯: '2026-02-30', 기준건너뜀: true }), /달력/);
  assert.throws(() => 손.편세우기({ 편폴더: path.join(뿌리, 'LAB_손글씨이름_a_mn_20260230'), 이름: 'Номин', 기준건너뜀: true }), /달력/);
  assert.throws(() => 오.편세우기({ 편폴더: path.join(뿌리, 'LAB_오팔린_a_mn_20261208'), 슬롯: '2026-04-31', 마케팅폴더: 뿌리, 기준건너뜀: true }), /달력/);
  assert.throws(() => 오.편세우기({ 편폴더: path.join(뿌리, 'LAB_오팔린_a_mn_20261332'), 마케팅폴더: 뿌리, 기준건너뜀: true }), /달력/);
  const r손 = 손.편세우기({ 편폴더: path.join(뿌리, '몽골이름_a_mn_20261208'), 이름: 'Номин', 기준건너뜀: true, 부품자리: 부품없음() });
  assert.ok(r손.경고.some((x) => /LAB_손글씨이름_/.test(x)) && r손.남은일.some((x) => /^경고:/.test(x)));
  const r오 = 오.편세우기({ 편폴더: path.join(뿌리, '오팔린_a_mn_20261208'), 마케팅폴더: 뿌리, 기준건너뜀: true });
  assert.ok(r오.경고.some((x) => /LAB_리벳/.test(x) && /순번/.test(x)));
  // 현역 접두와 일치하는 멤버(또는 중립 LAB_PULSE_)는 경고 0건, 음성 경계(LAB_윤슬기 · LAB_PULSEX · 소문자 lab_pulse)는 이름 경고
  for (const [이름, 멤버] of [['LAB_리벳_a_mn_20261208', '카린'], ['LAB_녹틴_a_mn_20261208', '태혁'], ['LAB_PULSE_a_mn_20261208', null], ['LAB_윤슬_a_mn_20261208', '윤슬'], ['LAB_노아_a_mn_20261208', '노아'], ['LAB_시우_a_mn_20261208', '시우']]) {
    assert.deepEqual(오.편세우기({ 편폴더: path.join(뿌리, 이름), ...(멤버 ? { 멤버 } : {}), 마케팅폴더: 뿌리, 기준건너뜀: true }).경고, [], 이름);
  }
  for (const 오탐 of ['LAB_윤슬기_a_mn_20261208', 'LAB_PULSEX_a_mn_20261208']) {
    assert.ok(오.편세우기({ 편폴더: path.join(뿌리, 오탐), 마케팅폴더: 뿌리, 기준건너뜀: true }).경고.some((x) => /전용 틀 자동 분기/.test(x)), 오탐);
  }
  assert.ok(오.편세우기({ 편폴더: path.join(뿌리, 'lab_pulse_a_mn_20261208'), 마케팅폴더: 뿌리, 기준건너뜀: true }).경고.some((x) => /순번/.test(x)), '소문자 lab_pulse_는 순번 경고');
});

test('두 편틀 — --실행은 편 폴더 OS잠금을 쥔다(이미 잠겨 있으면 멈추고 아무것도 쓰지 않는다 · 끝나면 푼다)(GA2)', async () => {
  const 손 = await 들이기(손글씨틀);
  const 오 = await 들이기(오팔린틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 잠금폴더 = 임시('잠금');
  const 뿌리 = 임시('잠금편');
  for (const [틀, 편, 인자] of [
    [손, path.join(뿌리, 'LAB_손글씨이름_노민_mn_20261208'), { 이름: 'Номин', 부품자리: 부품없음() }],
    [오, path.join(뿌리, 'LAB_오팔린_a_mn_20261208'), { 마케팅폴더: 뿌리 }],
  ]) {
    const 쥔 = OS잠금(틀.잠금경로(편, { 잠금폴더 }));
    assert.ok(!쥔.busy);
    try {
      assert.throws(() => 틀.편세우기({ 편폴더: 편, ...인자, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 }), /잠그고 있다/);
      assert.equal(fs.existsSync(편), false);
    } finally { 쥔.풀기(); }
    틀.편세우기({ 편폴더: 편, ...인자, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 });
    assert.ok(fs.existsSync(path.join(편, '게시', '준비.json')));
    const 다시 = OS잠금(틀.잠금경로(편, { 잠금폴더 }));
    assert.ok(!다시.busy, '세운 뒤 잠금을 푼다');
    다시.풀기();
  }
  assert.equal(path.dirname(손.잠금경로(path.join(뿌리, 'x'))), 시험잠금, '시험은 SYNK_TEMPLATE_LOCK_DIR 시험 폴더(CC10)');
  { const 옛 = process.env.SYNK_TEMPLATE_LOCK_DIR; delete process.env.SYNK_TEMPLATE_LOCK_DIR; try { assert.match(손.잠금경로(path.join(뿌리, 'x')), /synk-template-locks[\\/][0-9a-f]{24}\.lock\.sqlite$/); } finally { process.env.SYNK_TEMPLATE_LOCK_DIR = 옛; } }
});

test('손글씨이름 — --다음이름 --실행은 후보 장부를 잠근 채 고른다(잠겨 있으면 멈춤) · --덮어쓰기로 다시 세우면 제 이름을 지킨다(GA8 · CA6)', async () => {
  const { 편세우기, 잠금경로 } = await 들이기(손글씨틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 잠금폴더 = 임시('장부잠금');
  const 뿌리 = 임시('손다음2');
  const 마케팅 = path.join(뿌리, '마케팅');
  fs.mkdirSync(마케팅);
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'], 요청수: 7, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Номин', 한글: '노민', 음절: ['노', '민'], 요청수: 3, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
  ]);
  const 편 = path.join(마케팅, 'LAB_손글씨이름_훌란_mn_20261208');
  const 쥔 = OS잠금(잠금경로(장부, { 잠금폴더 }));
  try {
    assert.throws(() => 편세우기({ 편폴더: 편, 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 }), /후보 장부/);
    assert.equal(fs.existsSync(편), false);
  } finally { 쥔.풀기(); }
  const 기본 = { 편폴더: 편, 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 실행: true, 기준건너뜀: true, 부품자리: 부품없음(), 잠금폴더 };
  assert.equal(편세우기(기본).이름, 'Хулан');
  // 같은 편을 --덮어쓰기로 다시 세워도 Хулан(제 이름) — 다음 후보 Номин으로 밀리지 않는다
  const r = 편세우기({ ...기본, 덮어쓰기: true });
  assert.equal(r.이름, 'Хулан');
  assert.match(r.출처, /다시 세움/);
});

test('오팔린 — 네 판 모두 AI표시 · 명시한 --마케팅폴더가 없으면 멈춤 · 깨진 준비.json은 경고 · 다음 편과도 포맷이 겹치지 않는다(GA5 · GA10 · GA11)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오보완');
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_오팔린_x_mn_20261210'), 마케팅폴더: path.join(마케팅, '없는폴더'), 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /마케팅폴더/.test(e.message));
  const r0 = spawnSync(process.execPath, [오팔린틀, path.join(마케팅, 'LAB_오팔린_x_mn_20261210'), '--마케팅폴더', path.join(마케팅, '없는폴더'), '--기준건너뜀', '--json'], { encoding: 'utf8' });
  assert.equal(r0.status, 1);
  assert.match(JSON.parse(r0.stdout).사유, /마케팅폴더가 없다/);
  const r0b = spawnSync(process.execPath, [오팔린틀, path.join(마케팅, 'LAB_오팔린_x_mn_20261210'), '--마케팅폴더', path.join(마케팅, '없는폴더'), '--실행', '--기준건너뜀'], { encoding: 'utf8' });
  assert.equal(r0b.status, 1);
  assert.match(r0b.stderr, /멈춤: --마케팅폴더가 없다/); // CC6
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_오팔린_x_mn_20261210')), false);
  실사편(마케팅, 'LAB_리벳_앞_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '레아', 실사포맷: '한단어억양' });
  실사편(마케팅, 'LAB_녹틴_뒤_mn_20261210', { 슬롯: '2026-12-11', 출연멤버: '카일', 실사포맷: '현지어인사' });
  fs.mkdirSync(path.join(마케팅, 'LAB_PULSE_깨짐_mn_20261201', '게시'), { recursive: true });
  fs.writeFileSync(path.join(마케팅, 'LAB_PULSE_깨짐_mn_20261201', '게시', '준비.json'), '{ 깨짐');
  const 편 = path.join(마케팅, 'LAB_PULSE_빈칸_mn_20261209');
  const r = 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.equal(r.슬롯, '2026-12-10');
  assert.equal(r.직전.이름, 'LAB_리벳_앞_mn_20261208');
  assert.equal(r.다음.이름, 'LAB_녹틴_뒤_mn_20261210');
  assert.equal(r.멤버, '노아', '레아와 카일 사이에는 두 그룹을 피해서 노아');
  assert.ok(![r.직전.포맷, r.다음.포맷].includes(r.포맷), r.포맷);
  assert.ok(r.경고.some((x) => /깨진 준비\.json/.test(x) && /LAB_PULSE_깨짐/.test(x)));
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.deepEqual(준비.판.map((p) => p.AI표시), [true, true, true, true]);
  // 체크리스트 명령은 저장소 뿌리 기준 경로(CA4)
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.match(기획, /tools\/입모양검사\.py docs\/마케팅\/LAB_PULSE_빈칸_mn_20261209\/게시\/01-ig-fb-mn\/video\.mp4 .*--밖 docs\/마케팅\/LAB_PULSE_빈칸_mn_20261209\/게시\/01-ig-fb-mn\/video_입모양/);
  assert.match(기획, /마감레일\.mjs docs\/마케팅\/LAB_PULSE_빈칸_mn_20261209\/vfx_계획\.json --밖 docs\/마케팅\/LAB_PULSE_빈칸_mn_20261209\/vfx_마감 --편 docs\/마케팅\/LAB_PULSE_빈칸_mn_20261209 /);
  assert.doesNotMatch(기획, /<편 폴더>|<vfx_계획\.json>/);
});

test('오팔린 — 다른 파일이 있으면 --덮어쓰기 없이 멈추고, --덮어쓰기 --실행은 새 칸표보다 큰 번호의 옛 지시문을 지운다(GA1 · GA9)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오덮기');
  const 편 = path.join(마케팅, 'LAB_오팔린_다시_mn_20261208');
  for (const 칸 of ['이미지지시문', '영상지시문']) {
    fs.mkdirSync(path.join(편, 칸), { recursive: true });
    for (const n of ['C01', 'C07', 'C09']) fs.writeFileSync(path.join(편, 칸, `${n}.txt`), `옛 ${n}`);
    fs.writeFileSync(path.join(편, 칸, '메모.txt'), '손 메모');
  }
  const 미리 = 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.ok(미리.덮어쓸것.includes('이미지지시문/C01.txt'));
  assert.deepEqual(미리.지울것, ['이미지지시문/C07.txt', '이미지지시문/C09.txt', '영상지시문/C07.txt', '영상지시문/C09.txt']);
  assert.throws(() => 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /덮어쓰기/.test(e.message));
  assert.equal(fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8'), '옛 C01');
  assert.equal(fs.existsSync(path.join(편, '기획.md')), false);
  const r = 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 덮어쓰기: true, 기준건너뜀: true });
  assert.equal(r.칸표.줄.length, 5);
  for (const 칸 of ['이미지지시문', '영상지시문']) {
    assert.deepEqual(fs.readdirSync(path.join(편, 칸)).sort(), ['C01.txt', 'C02.txt', 'C03.txt', 'C04.txt', 'C05.txt', '메모.txt']);
  }
});

test('오팔린 엔드카드 — 긴 CTA는 두 줄 · 글자 줄임(최소 34px)으로 좌우 70px 안전선 안에 들어간다(GA13)', async () => {
  const { 엔드카드SVG, CTA맞추기, 글폭, CTA안전폭, 안전선 } = await 들이기(엔드카드틀);
  assert.equal(CTA안전폭, 940);
  assert.deepEqual(CTA맞추기('Сэтгэгдэлд бичээрэй!'), { 줄: ['Сэтгэгдэлд бичээрэй!'], 크기: 56 });
  for (const 글 of ['Сэтгэгдэлд нэрээ бичээд найзуудаа тэмдэглээрэй, маргааш дахиад уулзъя!', 'Ш'.repeat(90), 'ЖЮФЫ ЩШДМ WWWW '.repeat(8), '한국어로 댓글을 남겨 주시면 다음 편에서 꼭 읽어 드릴게요 고마워요']) {
    const r = CTA맞추기(글);
    assert.ok(r.줄.length <= 2 && r.크기 >= 34 && r.크기 <= 56, JSON.stringify(r));
    for (const 줄 of r.줄) assert.ok(글폭(줄, r.크기) <= 940, `${줄} @${r.크기}`);
    const svg = 엔드카드SVG({ 멤버: '윤슬', 포맷: '귀테스트', CTA: 글 });
    const cta = /<g id="cta"[^>]*>([\s\S]*?)<\/g>/.exec(svg)[1];
    const 줄들 = [...cta.matchAll(/<text [^>]*y="(\d+)"[^>]*font-size="(\d+)"[^>]*>([^<]*)</g)];
    assert.equal(줄들.length, r.줄.length + 1, '줄 + @synk.mn');
    for (const m of 줄들) assert.ok(Number(m[1]) >= 안전선.위 && Number(m[1]) <= 1920 - 안전선.아래, m[0]);
  }
});

// ─────────────────────────────── 2026-12-07 2차 검수 P1 마감(3차) ───────────────────────────────
const 남은임시 = (dir) => {
  const 찾은 = [];
  const 돌기 = (d) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, x.name); if (x.isDirectory() && !x.isSymbolicLink()) 돌기(f); else if (/\.(tmp|bak)$/.test(x.name)) 찾은.push(f); } };
  if (fs.existsSync(dir)) 돌기(dir);
  return 찾은;
};

test('손글씨이름 --보충 — 빠진 틀 파일 · 글꼴만 채우고 config.ts · 기획.md · 대본 · 준비.json은 건드리지 않는다(GA1 · CA2)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 편 = path.join(임시('손보충'), 'LAB_손글씨이름_노민_mn_20261208');
  편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const 지킬 = ['remotion/src/name/config.ts', '기획.md', '검문/대본_mn.txt', '게시/준비.json'];
  const 옛 = {};
  // 준비.json은 JSON 꼴을 지킨 채 손으로 고친다(깨진 준비.json은 --보충도 멈춘다 — B2 · GB2)
  for (const 안 of 지킬) {
    const f = path.join(편, ...안.split('/'));
    if (안.endsWith('.json')) fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), 손메모: `손으로 고침 ${안}` }, null, 2) + '\n');
    else fs.appendFileSync(f, `\n// 손으로 고침 ${안}\n`);
    옛[안] = fs.readFileSync(f, 'utf8');
  }
  fs.rmSync(path.join(편, 'remotion', 'src', 'lib', 'fonts.ts'));
  const 글꼴 = fs.readdirSync(path.join(편, 'remotion', 'public', 'fonts'));
  assert.ok(글꼴.length > 0);
  fs.rmSync(path.join(편, 'remotion', 'public', 'fonts', 글꼴[0]));
  // 다른 이름 · 덮어쓰기와 함께는 멈춘다
  assert.throws(() => 편세우기({ 편폴더: 편, 이름: 'Хулан', 보충: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /보충/.test(e.message));
  assert.throws(() => 편세우기({ 편폴더: 편, 보충: true, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /보충/.test(e.message));
  const r = 편세우기({ 편폴더: 편, 보충: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.이름, 'Номин');
  assert.deepEqual([...r.쓸것].sort(), [`remotion/public/fonts/${글꼴[0]}`, 'remotion/src/lib/fonts.ts'].sort());
  assert.deepEqual(r.덮어쓸것, []);
  for (const 안 of 지킬) assert.equal(fs.readFileSync(path.join(편, ...안.split('/')), 'utf8'), 옛[안], 안);
  assert.ok(fs.existsSync(path.join(편, 'remotion', 'src', 'lib', 'fonts.ts')));
  assert.ok(fs.existsSync(path.join(편, 'remotion', 'public', 'fonts', 글꼴[0])));
  // CLI --보충 --실행도 받는다 · 글꼴 오류 안내는 --보충 --실행을 가리킨다
  const c = spawnSync(process.execPath, [손글씨틀, 편, '--이름', 'Номин', '--보충', '--실행', '--기준건너뜀'], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
  for (const 안 of 지킬) assert.equal(fs.readFileSync(path.join(편, ...안.split('/')), 'utf8'), 옛[안], 안);
  const 글꼴안내 = fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'lib', 'fonts.ts'), 'utf8');
  assert.match(글꼴안내, /--보충 --실행/);
});

test('손글씨이름 --다음이름 --덮어쓰기 — 준비.json의 자기 이름은 장부에서 제작됨이어도 그대로 지킨다(GA2)', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손자기');
  const 마케팅 = path.join(뿌리, '마케팅');
  fs.mkdirSync(마케팅);
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'], 요청수: 9, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Номин', 한글: '노민', 음절: ['노', '민'], 요청수: 3, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: true },
  ]);
  const 편 = path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261208');
  편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const r = 편세우기({ 편폴더: 편, 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r.이름, 'Номин', '제작됨인 자기 이름도 다른 후보(Хулан)로 바뀌지 않는다');
  assert.equal(r.한글, '노민');
  assert.match(r.출처, /자기 이름 유지/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).손글씨이름.이름, 'Номин');
});

test('손글씨이름 --실행 — 쓰기 자리 선검증(링크 탈출 · 상위 파일) · 덮어쓰기 중간 실패는 전부 되돌리고 · 경쟁 생성 파일은 덮지 않는다(GA3 · GA4)', async () => {
  const { 편세우기, 편틀오류, 잠금경로 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손안전');
  const 밖 = path.join(뿌리, '밖');
  fs.mkdirSync(밖);
  // 편 안 게시/가 편 폴더 밖을 가리키는 링크면 아무것도 쓰지 않는다
  const 편1 = path.join(뿌리, 'LAB_손글씨이름_a_mn_20261208');
  fs.mkdirSync(편1);
  fs.symlinkSync(밖, path.join(편1, '게시'), 'junction');
  assert.throws(() => 편세우기({ 편폴더: 편1, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() }), (e) => e instanceof 편틀오류 && /편 폴더 밖/.test(e.message));
  assert.deepEqual(fs.readdirSync(밖), []);
  assert.deepEqual(fs.readdirSync(편1), ['게시']);
  // 상위가 일반 파일이면 멈춘다
  const 편2 = path.join(뿌리, 'LAB_손글씨이름_b_mn_20261208');
  fs.mkdirSync(편2);
  fs.writeFileSync(path.join(편2, '검문'), '파일');
  assert.throws(() => 편세우기({ 편폴더: 편2, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() }), (e) => e instanceof 편틀오류 && /폴더가 아니다/.test(e.message));
  assert.deepEqual(fs.readdirSync(편2), ['검문']);
  // 덮어쓰기 중간 실패 — 이미 바꾼 파일까지 옛 내용으로 되돌리고 임시 · 백업을 남기지 않는다
  const 편3 = path.join(뿌리, 'LAB_손글씨이름_c_mn_20261208');
  편세우기({ 편폴더: 편3, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const 옛기획 = fs.readFileSync(path.join(편3, '기획.md'), 'utf8');
  const 옛설정 = fs.readFileSync(path.join(편3, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
  const 고리 = (안) => { if (안 === '게시/준비.json') throw new Error('시험 실패 주입'); };
  assert.throws(() => 편세우기({ 편폴더: 편3, 이름: 'Хулан', 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), 시험고리: 고리 }), /시험 실패 주입/);
  assert.equal(fs.readFileSync(path.join(편3, '기획.md'), 'utf8'), 옛기획);
  assert.equal(fs.readFileSync(path.join(편3, 'remotion', 'src', 'name', 'config.ts'), 'utf8'), 옛설정);
  assert.equal(JSON.parse(fs.readFileSync(path.join(편3, '게시', '준비.json'), 'utf8')).손글씨이름.이름, 'Номин');
  assert.deepEqual(남은임시(편3), []);
  // 덮어쓰기가 아니면 그 사이 다른 실행이 만든 파일을 덮지 않고, 이번에 놓은 파일은 걷는다
  const 편4 = path.join(뿌리, 'LAB_손글씨이름_d_mn_20261208');
  const 경쟁 = (안) => { if (안 === '기획.md') fs.writeFileSync(path.join(편4, '기획.md'), '다른 실행'); };
  assert.throws(() => 편세우기({ 편폴더: 편4, 이름: 'Номин', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), 시험고리: 경쟁 }), (e) => e instanceof 편틀오류 && /그 사이/.test(e.message));
  assert.equal(fs.readFileSync(path.join(편4, '기획.md'), 'utf8'), '다른 실행');
  assert.equal(fs.existsSync(path.join(편4, 'remotion', 'package.json')), false, '먼저 놓은 파일은 걷는다');
  assert.deepEqual(남은임시(편4), []);
  // 잠금 열쇠는 실경로 — 링크를 거친 경로도 같은 잠금
  const 링크 = path.join(뿌리, '링크');
  fs.symlinkSync(뿌리, 링크, 'junction');
  assert.equal(잠금경로(path.join(링크, 'LAB_손글씨이름_c_mn_20261208')), 잠금경로(편3));
  assert.equal(잠금경로(path.join(링크, '아직없음', 'x')), 잠금경로(path.join(뿌리, '아직없음', 'x')));
});

test('손글씨이름 — 하이픈 이름은 파트마다 키릴 조각을 나누고(GA5) · 규칙 문구는 「Зарим гийгүүлэгч」(GA6) · 안쪽 판정은 「..보관」을 밖으로 치지 않는다(GA8)', async () => {
  const { 키릴조각, 설정글, 안쪽인가 } = await 들이기(손글씨틀);
  const 조각 = 키릴조각('Мөнх-Эрдэнэ', [...'뭉흐에르데네']);
  assert.deepEqual(조각, ['мөн', 'х', 'э', 'р', 'дэ', 'нэ']);
  assert.ok(!조각.includes('хэ'), '파트 경계를 넘는 хэ 합침 없음');
  assert.ok(조각.every((x) => /^[а-яёөү]+$/.test(x)), '한글 폴백 없음');
  assert.deepEqual(키릴조각('Бат-Эрдэнэ', [...'바트에르데네']), ['ба', 'т', 'э', 'р', 'дэ', 'нэ']);
  assert.deepEqual(키릴조각('Батбаяр', [...'바트바야르']), ['ба', 'т', 'ба', 'я', 'р'], '하이픈 없는 이름은 그대로');
  const 글 = 설정글({ mongolian: 'Отгонбаяр', hangul: '오트곤바야르', syllables: [...'오트곤바야르'], slotDate: '2026-12-10' });
  assert.match(글, /rule: \['Зарим гийгүүлэгч', 'тусдаа нэг үе болно!'\]/);
  assert.doesNotMatch(글, /Эгшиггүй гийгүүлэгч бүр/);
  const 뿌리 = 임시('안쪽');
  assert.equal(안쪽인가(뿌리, path.join(뿌리, '..보관', 'x')), true);
  assert.equal(안쪽인가(뿌리, 뿌리), true);
  assert.equal(안쪽인가(뿌리, path.join(뿌리, '..', 'x')), false);
  assert.equal(안쪽인가(뿌리, path.dirname(뿌리)), false);
});

test('손글씨이름 화면 — 쓰기 폭 상한 720px(이름표 752px 안) · 몽골어 음절 줄은 최대 740px · 긴 이름은 글자를 줄여 x <= 920 안전선(GA7 · CA1)', () => {
  const 이름틀 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'name');
  const 시간표 = fs.readFileSync(path.join(이름틀, 'timeline.ts'), 'utf8');
  assert.match(시간표, /Math\.floor\(\(720 - \(N - 1\) \* GAP\) \/ N\)/);
  assert.doesNotMatch(시간표, /780/);
  const 화면 = fs.readFileSync(path.join(이름틀, 'Film.tsx'), 'utf8');
  assert.match(화면, /SYL_LINE_MAX = 740/);
  assert.match(화면, /Math\.min\(40, Math\.floor\(SYL_LINE_MAX \/ Math\.max\(1, text\.length \* 0\.62\)\)\)/);
  assert.match(화면, /maxWidth=\{SYL_LINE_MAX\}/);
  // 같은 셈을 시험에서 다시 — 6~12음절 칸 폭과 긴 음절 줄
  const GAP = 14;
  for (let N = 6; N <= 12; N++) { const s = Math.min(126, Math.floor((720 - (N - 1) * GAP) / N)); assert.ok(s * N + (N - 1) * GAP <= 720 && 720 < 752, `N=${N}`); }
  const 크기 = (text) => Math.min(40, Math.floor(740 / Math.max(1, text.length * 0.62)));
  for (const 줄 of ['Монгол хэлээр 3 үе: Ба · тба · яр', `Монгол хэлээр 7 үе: ${Array(7).fill('Ганбаатар').join(' · ')}`]) {
    const 폭 = 줄.length * 0.62 * 크기(줄);
    assert.ok(폭 <= 740, `${폭}`);
    assert.ok(492 + 740 / 2 <= 920, '중앙 492px · 최대 폭 740px → 오른쪽 끝 862px');
  }
});

test('손글씨이름 화면 — 6종 테마(짝수 밝음·정방향 / 홀수 어두움·반전) · 엔드카드 문구 6종 모두 다름 · 칩·번호 간격 · BGM 0.62 · 규칙 줌 · 알약 +14 안전선', async () => {
  const 이름틀 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'name');
  const 화면 = fs.readFileSync(path.join(이름틀, 'Film.tsx'), 'utf8');
  const 시간표 = fs.readFileSync(path.join(이름틀, 'timeline.ts'), 'utf8');
  const 설정 = fs.readFileSync(path.join(이름틀, 'config.ts'), 'utf8');
  // THEMES 배열 글을 그대로 떼어 값으로 읽는다(TSX라 바로 들일 수 없다)
  const 배열글 = /export const THEMES: Theme\[\] = (\[[\s\S]*?\n\]);/.exec(화면);
  assert.ok(배열글, 'Film.tsx에 THEMES 배열');
  const THEMES = new Function(`return ${배열글[1]};`)();
  assert.equal(THEMES.length, 6);
  const 밝기 = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  THEMES.forEach((th, i) => {
    if (i % 2 === 0) {
      assert.equal(th.deskFlip, false, `${i} 정방향`);
      assert.ok(밝기(th.bg) > 150, `${i} 밝은 배경 ${th.bg}`);
      assert.doesNotMatch(th.deskFilter, /brightness\(0\./, `${i} 책상을 어둡게 하지 않는다`);
    } else {
      assert.equal(th.deskFlip, true, `${i} 좌우반전`);
      assert.ok(밝기(th.bg) < 60, `${i} 어두운 배경 ${th.bg}`);
      assert.match(th.deskFilter, /brightness\(0\.\d+\)/, `${i} 책상도 어둡게`);
    }
    assert.equal(th.ask.length, 2);
    assert.match(th.comment, /↓$/);
  });
  for (const 칸 of ['yourName', 'comment']) assert.equal(new Set(THEMES.map((th) => th[칸])).size, 6, `${칸} 6종 모두 다름`);
  assert.equal(new Set(THEMES.map((th) => th.ask.join(' '))).size, 6, 'ask 6종 모두 다름');
  // 첫 테마는 첫 편 그대로(하위 호환)
  assert.deepEqual({ bg: THEMES[0].bg, yourName: THEMES[0].yourName, ask: THEMES[0].ask, comment: THEMES[0].comment },
    { bg: '#D9BE95', yourName: 'Таны нэр', ask: ['Таны нэр', 'хэдэн үе болох бол?'], comment: 'Нэрээ сэтгэгдэлд бичээрэй ↓' });
  // 선택: theme 숫자 우선, 없으면 slotDate의 UTC 일수, 음수·옛 config도 안전
  assert.match(화면, /export const pickTheme = \(slotDate\?: string, theme\?: number\)/);
  assert.match(화면, /export const THEME = pickTheme\(CONFIG\.slotDate, \(CONFIG as \{ theme\?: number \}\)\.theme\)/);
  assert.match(화면, /\(\(base % n\) \+ n\) % n/);
  assert.match(설정, /theme\?: number;/);
  // 화면이 THEME을 쓴다
  for (const 줄 of [/backgroundColor: THEME\.bg/, /THEME\.deskFlip \? 'scaleX\(-1\)' : undefined/, /THEME\.deskFilter !== 'none' \? THEME\.deskFilter : undefined/,
    /yourName: THEME\.yourName/, /ask: THEME\.ask/, /comment: THEME\.comment/, /coral: THEME\.coral/, /red: THEME\.red/, /brown: THEME\.brown/, /cream: THEME\.cream/, /rom: THEME\.rom/]) assert.match(화면, 줄);
  // 발음 칩과 한글 획 21px+ 간격 · 5~6음절 가로 여유
  assert.match(시간표, /cy: BASE_WRITE\.cy \+ \(N <= 3 \? 28 : 20\)/);
  assert.match(시간표, /: N <= 3 \? 176 : 156, gap: GAP \}/);
  // 두 번 적는 소리 편(세 글자까지)만 번호를 빼고 글자와 칩을 더 키운다 — 흰 종이(y 840~1174) 안이고 칩과 획이 겹치지 않는다
  assert.match(시간표, /export const BIG_PAIR = DOUBLE !== null && N <= 3;/);
  assert.match(시간표, /BIG_PAIR \? \{ \.\.\.BASE, cy: BASE_WRITE\.cy \+ 68, s: 196 \} : BASE/);
  assert.match(화면, /BIG_PAIR \? \{ half: 105, fontSize: 56, padding: '5px 20px 9px', top: 10 \} :/);
  assert.ok(840 + 10 + 56 + 5 + 9 + 4 < 978 + 68 - 196 / 2 && 978 + 68 + 196 / 2 < 1174 && 105 * 2 <= 196 + 14);
  assert.ok(Math.abs((28 - 176 / 2) - (20 - 156 / 2)) <= 2, '세 글자까지 키운 획도 윗선은 예전 자리(2px 안) — 발음 칩과 겹치지 않는다');
  assert.match(화면, /top: STICKER\.y \+ STICKER\.band \+ chip\.top/);
  assert.match(화면, /N >= 5 \? \{ half: 54, fontSize: 28, padding: '4px 10px 5px', top: 10 \} : N <= 3 \? \{ half: 95, fontSize: 40, padding: '4px 18px 6px', top: 6 \} : \{ half: 70, fontSize: 34, padding: '5px 16px 6px', top: 10 \}/);
  assert.ok(95 * 2 <= 176 + 14, '세 글자까지 키운 칩 폭(190px)도 이웃 칸 간격(190px) 안');
  assert.match(화면, /top: WRITE\.cy \+ WRITE\.s \/ 2 \+ 12/);
  assert.match(화면, /const dot = N >= 6 \? 44 : 54/);
  assert.match(화면, /fontSize: N >= 6 \? 30 : 36/);
  for (let N = 5; N <= 6; N++) {
    const GAP = 14, s = Math.min(126, Math.floor((720 - (N - 1) * GAP) / N));
    assert.ok(108 <= s + GAP, `N=${N} 칩 폭 108px이 이웃 칸 간격(${s + GAP}px) 안`);
    if (N >= 6) assert.ok(44 <= s + GAP, `N=${N} 번호 44px`);
  }
  // 긴 규칙 구간 줌(단조 증가 보호 + 우측 920px 안전선 유지) · 하단 알약 안전선 · BGM
  assert.match(화면, /zMid > zStart && zEnd > zMid/);
  assert.match(화면, /\[0, 0\.04, 0\.05\]/);
  assert.match(화면, /transformOrigin: `\$\{WRITE\.cx\}px \$\{STICKER\.y \+ STICKER\.h \/ 2\}px`/);
  assert.ok(492 + (892 - 492) * 1.05 + 7 <= 920, '최대 줌(1.05) + 최대 우측 이동(+7px)에도 x <= 920 안전선 유지');
  assert.equal((화면.match(/top: STICKER\.y \+ STICKER\.h \+ 14,/g) || []).length, 2, 'Pills · EndCard 두 묶음');
  assert.doesNotMatch(화면, /STICKER\.h \+ 30/);
  assert.match(화면, /const BGM_BASE = 0\.62;/);
  assert.match(화면, /const BGM_DUCKED = BGM_BASE \* Math\.pow\(10, -10 \/ 20\);/);
  // 새편.mjs 끝줄 문구표는 Film.tsx THEMES와 글자까지 같고, 월·연 경계 포함 이웃한 슬롯끼리 끝줄이 겹치지 않는다
  const { 끝문구표, 끝줄고르기, 테마번호, 편세우기 } = await 들이기(손글씨틀);
  assert.deepEqual(끝문구표.map((r) => ({ ask: [...r.ask], comment: r.comment })), THEMES.map((th) => ({ ask: th.ask, comment: th.comment })));
  assert.equal(끝줄고르기('2026-12-06', 0), 'Таны нэр хэдэн үе болох бол? / Нэрээ сэтгэгдэлд бичээрэй');
  for (let d = 1; d <= 30; d++) {
    const a = `2026-12-${String(d).padStart(2, '0')}`, b = `2026-12-${String(d + 1).padStart(2, '0')}`;
    assert.notEqual(끝줄고르기(a), 끝줄고르기(b), `${a} · ${b}`);
    assert.notEqual(테마번호(a) % 2, 테마번호(b) % 2, `명암 교대 ${a} · ${b}`);
  }
  for (const [a, b] of [['2026-12-31', '2027-01-01'], ['2026-02-28', '2026-03-01'], ['2026-04-30', '2026-05-01']]) {
    assert.notEqual(끝줄고르기(a), 끝줄고르기(b), `월·연 경계 ${a} · ${b}`);
    assert.notEqual(테마번호(a) % 2, 테마번호(b) % 2, `월·연 경계 명암 교대 ${a} · ${b}`);
  }
  // 12-15부터 손글씨이름은 수요일 주 1회 — 이웃한 두 수요일(7일 간격)도 끝줄 · 명암이 겹치지 않는다
  assert.notEqual(테마번호('2026-12-16') % 2, 테마번호('2026-12-23') % 2, '이웃 수요일 명암 교대');
  const 준비들 = ['2026-12-16', '2026-12-23'].map((슬롯) => 편세우기({ 편폴더: path.join(임시('손끝줄'), 'LAB_손글씨이름_바트조리그_mn_20261209'), 이름: 'Батзориг', 슬롯, 기준건너뜀: true, 부품자리: 부품없음() }).준비);
  assert.equal(준비들[0].끝줄, 끝줄고르기('2026-12-16'));
  assert.equal(준비들[1].끝줄, 끝줄고르기('2026-12-23'));
  assert.notEqual(준비들[0].끝줄, 준비들[1].끝줄);
  assert.doesNotMatch(준비들[0].끝줄, /↓/);
  // 설정글의 NameConfig도 theme 선택 칸을 맞춘다
  const { 설정글 } = await 들이기(손글씨틀);
  assert.match(설정글({ mongolian: 'Батзориг', hangul: '바트조리그', syllables: [...'바트조리그'], slotDate: '2026-12-10' }), /theme\?: number;/);
});

test('손글씨이름 --다음이름 — --마케팅폴더 없이 저장소 밖 편 폴더면 그 부모 폴더의 기제작 편도 제작됨으로 친다(GA9)', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손부모');
  const 부모 = path.join(뿌리, '편들');
  fs.mkdirSync(부모);
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Туршилнэр', 한글: '투르실', 음절: ['투', '르', '실'], 요청수: 9, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Шалгалнэр', 한글: '샬갈', 음절: ['샬', '갈'], 요청수: 3, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
  ]);
  편세우기({ 편폴더: path.join(부모, 'LAB_손글씨이름_투르실_mn_20261208'), 이름: 'Туршилнэр', 한글: '투르실', 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const r = 편세우기({ 편폴더: path.join(부모, 'LAB_손글씨이름_다음_mn_20261209'), 다음이름: true, 후보파일: 장부, 기준건너뜀: true });
  assert.equal(r.이름, 'Шалгалнэр', '부모 폴더에 이미 만든 Туршилнэр은 건너뛴다');
});

test('PULSE 실사 — 같은 슬롯 날짜의 다른 편이 있으면 --덮어쓰기 없이 멈추고 덮어쓰기면 경고(GB1 · CB1) · 마케팅 폴더 순번 잠금(GB2 · CB2)', async () => {
  const { 편세우기, 편틀오류, 잠금경로 } = await 들이기(오팔린틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 마케팅 = 임시('오같은날');
  실사편(마케팅, 'LAB_리벳_먼저_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '윤슬', 실사포맷: '한단어억양' });
  const 편 = path.join(마케팅, 'LAB_녹틴_둘째_mn_20261208');
  assert.throws(() => 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /같은 슬롯\(2026-12-09 14:00\)/.test(e.message) && /LAB_리벳_먼저/.test(e.message));
  assert.equal(fs.existsSync(편), false);
  const r = 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 덮어쓰기: true, 기준건너뜀: true });
  assert.ok(r.경고.some((x) => /같은 슬롯/.test(x)), r.경고.join('\n'));
  // 마케팅 폴더 순번 잠금을 다른 실행이 쥐고 있으면 멈추고 아무것도 쓰지 않는다
  const 편2 = path.join(마케팅, 'LAB_PULSE_셋째_mn_20261209');
  const 잠금폴더 = 임시('오순번잠금');
  const 쥔 = OS잠금(잠금경로(마케팅, { 잠금폴더 }));
  try {
    assert.ok(!쥔.busy);
    assert.throws(() => 편세우기({ 편폴더: 편2, 마케팅폴더: 마케팅, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 }), (e) => e instanceof 편틀오류 && /PULSE 실사 순번/.test(e.message));
    assert.equal(fs.existsSync(편2), false);
  } finally { 쥔.풀기(); }
  const r2 = 편세우기({ 편폴더: 편2, 마케팅폴더: 마케팅, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 });
  assert.equal(r2.슬롯, '2026-12-10');
  const 다시 = OS잠금(잠금경로(마케팅, { 잠금폴더 }));
  assert.ok(!다시.busy, '끝나면 순번 잠금을 푼다');
  다시.풀기();
});

test('오팔린 --실행 — 정션 탈출 차단 · 실패 시 원상 복구(GB3 · GB5) · 저장소 밖 편은 편 폴더 기준 상대 경로(GB4) · C00은 지우지 않는다(GB6)', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오안전');
  const 밖 = 임시('오밖');
  const 편1 = path.join(마케팅, 'LAB_오팔린_링크_mn_20261208');
  fs.mkdirSync(편1);
  fs.symlinkSync(밖, path.join(편1, '이미지지시문'), 'junction');
  assert.throws(() => 편세우기({ 편폴더: 편1, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /편 폴더 밖/.test(e.message));
  assert.deepEqual(fs.readdirSync(밖), []);
  assert.deepEqual(fs.readdirSync(편1), ['이미지지시문']);
  fs.rmSync(path.join(편1, '이미지지시문'));
  // GB4 — 저장소 밖 편은 가짜 docs/마케팅/… 경로가 아니라 편 폴더 기준 상대 경로
  const 편 = path.join(마케팅, 'LAB_오팔린_복구_mn_20261208');
  편세우기({ 편폴더: 편, 포맷: '한단어억양', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.equal(준비.기획, '기획.md');
  assert.deepEqual(준비.최종본, ['게시/01-ig-fb-mn/video.mp4']);
  assert.ok(준비.판.every((p) => p.파일 === '게시/01-ig-fb-mn/video.mp4' && !/docs\/마케팅/.test(JSON.stringify(p))));
  // GB5 · GA7 — 덮어쓰기 삭제 단계 중간 실패(C07 삭제 뒤 opalin_endcard 삭제 직전 실패): 바꾼 파일 · 이미 지운 C07 · 남은 opalin_endcard 모두 원상 복구
  for (const 칸 of ['이미지지시문', '영상지시문']) { fs.writeFileSync(path.join(편, 칸, 'C07.txt'), '옛 C07'); fs.writeFileSync(path.join(편, 칸, 'C00.txt'), '표지 메모'); }
  fs.writeFileSync(path.join(편, '에셋', 'opalin_endcard.svg'), '<svg>old</svg>');
  const 옛기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  const 옛C01 = fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8');
  const 고리 = (안) => { if (안 === '에셋/opalin_endcard.svg') throw new Error('삭제 단계 실패 주입'); };
  assert.throws(() => 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 시험고리: 고리 }), /삭제 단계 실패 주입/);
  assert.equal(fs.readFileSync(path.join(편, '기획.md'), 'utf8'), 옛기획);
  assert.equal(fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8'), 옛C01);
  assert.equal(fs.readFileSync(path.join(편, '이미지지시문', 'C07.txt'), 'utf8'), '옛 C07', '삭제 루프에서 이미 옮긴 C07까지 복구');
  assert.equal(fs.readFileSync(path.join(편, '에셋', 'opalin_endcard.svg'), 'utf8'), '<svg>old</svg>');
  assert.equal(JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).실사포맷, '한단어억양');
  assert.deepEqual(남은임시(편), []);
  // GA1 · r2 GA3 — 기존 vfx/vfx_계획.json이 opalin_endcard.svg를 대소문자 무관하게 참조하면 지우지 않고 경고만 남긴다
  fs.mkdirSync(path.join(편, 'vfx'), { recursive: true });
  fs.writeFileSync(path.join(편, 'vfx', 'vfx_계획.json'), JSON.stringify({ endcard: { file: '../에셋/OPALIN_ENDCARD.svg' } }));
  const r참조 = 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 덮어쓰기: true, 기준건너뜀: true });
  assert.ok(!r참조.지울것.includes('에셋/opalin_endcard.svg'), 'vfx 계획이 대소문자 혼합으로 참조하는 엔드카드도 삭제 목록 제외');
  assert.ok(r참조.경고.some((x) => /vfx\/vfx_계획\.json/.test(x) && /opalin_endcard\.svg/.test(x)));
  fs.rmSync(path.join(편, 'vfx'), { recursive: true, force: true });
  // GB6 — 참조하는 vfx 계획이 없을 때만 초과 번호(C07 · C06)와 고아 opalin_endcard.svg를 지우고 C00은 남긴다
  const r = 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.deepEqual(r.지울것, ['이미지지시문/C06.txt', '이미지지시문/C07.txt', '영상지시문/C06.txt', '영상지시문/C07.txt', '에셋/opalin_endcard.svg']);
  assert.equal(fs.existsSync(path.join(편, '에셋', 'opalin_endcard.svg')), false, '고아 옛 엔드카드 정리');
  for (const 칸 of ['이미지지시문', '영상지시문']) assert.deepEqual(fs.readdirSync(path.join(편, 칸)).sort(), ['C00.txt', 'C01.txt', 'C02.txt', 'C03.txt', 'C04.txt', 'C05.txt']);
  assert.deepEqual(남은임시(편), []);
});

test('실사편목록 — 틀 · 은행 폴더 제외(GB9) · 읽기 오류는 빈 목록으로 삼키지 않음(GB10) · 준비.json 날짜도 달력 검증(GB11) · 옛 은퇴 멤버는 null 처리', async () => {
  const { 실사편목록, 편틀오류 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오목록');
  실사편(마케팅, 'LAB_오팔린은행', { 슬롯: '2026-12-01', 출연멤버: '윤슬' });
  실사편(마케팅, 'LAB_리벳_새틀', { 슬롯: '2026-12-01', 출연멤버: '윤슬' });
  실사편(마케팅, 'LAB_오팔린_없는날_mn_20261205', { 슬롯: '2026-02-30', 날짜: '2026-13-01', 출연멤버: '세린' });
  실사편(마케팅, 'LAB_녹틴_정상_mn_20261206', { 슬롯: '2026-12-07', 출연멤버: '태혁' });
  const 목록 = 실사편목록(마케팅);
  assert.deepEqual(목록.map((x) => [x.이름, x.날짜, x.멤버]), [['LAB_오팔린_없는날_mn_20261205', '2026-12-05', null], ['LAB_녹틴_정상_mn_20261206', '2026-12-07', '태혁']]);
  assert.deepEqual(실사편목록(path.join(마케팅, '없는폴더')), [], '없는 폴더만 빈 목록');
  const 파일 = path.join(마케팅, '파일.txt');
  fs.writeFileSync(파일, 'x');
  assert.throws(() => 실사편목록(파일), (e) => e instanceof 편틀오류 && /마케팅 폴더를 읽지 못했다/.test(e.message));
});

test('오팔린 엔드카드 — .svg 출력만 · 이미 있는 파일은 --덮어쓰기 없이 덮지 않음(GB7) · CJK 전각 1.0em(GB13) · 옵션 값 누락은 멈춤(GB14)', async () => {
  const { 엔드카드쓰기, 글폭, 인자읽기 } = await 들이기(엔드카드틀);
  const 폴더 = 임시('카드');
  assert.throws(() => 엔드카드쓰기(path.join(폴더, 'card.png'), { 멤버: '윤슬' }), /\.svg/);
  const f = path.join(폴더, 'card.svg');
  fs.writeFileSync(f, '옛 카드');
  assert.throws(() => 엔드카드쓰기(f, { 멤버: '윤슬' }), /덮어쓰기/);
  assert.equal(fs.readFileSync(f, 'utf8'), '옛 카드');
  엔드카드쓰기(f, { 멤버: '윤슬', 덮어쓰기: true });
  assert.match(fs.readFileSync(f, 'utf8'), /^<svg/);
  assert.deepEqual(fs.readdirSync(폴더), ['card.svg'], '임시 파일 없음');
  // CJK 전각
  for (const ch of ['漢', 'あ', 'カ', '「', '」', '。', '！', '，']) assert.equal(글폭(ch, 100), 100, ch);
  // 옵션 값 누락
  assert.throws(() => 인자읽기(['x.svg', '--멤버', '--포맷', '귀테스트']), /--멤버 뒤에 값이 필요하다/);
  assert.throws(() => 인자읽기(['x.svg', '--포맷']), /--포맷 뒤에 값이 필요하다/);
  const 실행 = (...a) => spawnSync(process.execPath, [엔드카드틀, ...a], { encoding: 'utf8' });
  const c1 = 실행(path.join(폴더, 'n.svg'), '--멤버', '--포맷', '귀테스트');
  assert.equal(c1.status, 2);
  assert.match(c1.stderr, /--멤버 뒤에 값이 필요하다/);
  assert.equal(fs.existsSync(path.join(폴더, 'n.svg')), false);
  const c2 = 실행(path.join(폴더, 'n.txt'), '--멤버', '윤슬');
  assert.equal(c2.status, 2);
  assert.match(c2.stderr, /\.svg/);
  const c3 = 실행(f, '--멤버', '카린');
  assert.equal(c3.status, 1);
  assert.match(c3.stderr, /덮어쓰기/);
  const c4 = 실행(f, '--멤버', '카린', '--덮어쓰기');
  assert.equal(c4.status, 0, c4.stderr);
  assert.match(fs.readFileSync(f, 'utf8'), /KARIN/);
});

// ─────────────────────────────── 손글씨이름 다국어 · 변주(2026-12-09 트랙 B) ───────────────────────────────
const 장부사본 = (언어) => {
  const d = 임시(`장부${언어}`);
  const f = path.join(d, `손글씨이름_후보_${언어}.json`);
  fs.copyFileSync(path.join(REPO, 'docs', '마케팅', '기획장부', `손글씨이름_후보_${언어}.json`), f);
  return f;
};

test('손글씨이름 다국어 — vi · ja · uz · pt-BR · en --다음이름 --실행: 언어 장부 · 현지 칸 · 언어 계정 판 · 대본 · nameRequestPost · 관문 통과', async () => {
  const { 편세우기, 화면문구읽기 } = await 들이기(손글씨틀);
  const 문구표 = 화면문구읽기().LOCALE_UI;
  // 기대값은 틀의 언어계정 표를 베끼지 않고 원장 기준으로 손으로 적는다(GD7) — 표가 어긋나면 여기서 걸린다
  const 기대계정 = { vi: ['lab-vn-instagram', 'lab-vn-youtube'], ja: ['lab-jp-instagram', 'lab-jp-youtube'], uz: ['lab-uz-instagram', 'lab-uz-youtube'], 'pt-BR': ['lab-br-youtube'], en: ['lab-us-youtube'] };
  const 기대시각 = { vi: '2026-12-16T13:00:00+07:00', ja: '2026-12-16T13:00:00+09:00', uz: '2026-12-16T13:00:00+05:00', 'pt-BR': '2026-12-16T13:00:00-03:00', en: '2026-12-16T21:00:00-05:00' };
  for (const 언어 of ['vi', 'ja', 'uz', 'pt-BR', 'en']) {
    const 마케팅 = 임시(`손${언어}`);
    const 장부 = 장부사본(언어);
    const 첫후보 = JSON.parse(fs.readFileSync(장부, 'utf8')).후보.find((x) => !x.제작됨);
    const 편 = path.join(마케팅, `LAB_손글씨이름_x_${언어}_20261215`);
    const r = 편세우기({ 편폴더: 편, 언어, 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
    assert.equal(r.언어, 언어);
    assert.equal(r.이름, 첫후보.이름, `${언어} 장부 1순위`);
    const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
    assert.equal(준비.형식, '손글씨이름');
    assert.equal(준비.언어, 언어);
    assert.equal(준비.손글씨변주, '단독');
    assert.equal(준비.nameRequestPost, true);
    assert.equal(준비.작업실등록, 언어 === 'en' ? false : undefined, `${언어} 작업실등록`);
    assert.deepEqual(준비.판.map((p) => p.계정), 기대계정[언어]);
    assert.ok(준비.판.every((p) => p.언어 === 언어), `${언어} 판 언어`);
    assert.deepEqual(판시각들(준비), 기대계정[언어].map(() => 기대시각[언어]), `${언어} 판 현지 시각`);
    assert.ok(fs.existsSync(path.join(편, '검문', `대본_${언어}.txt`)));
    const 대본 = fs.readFileSync(path.join(편, '검문', `대본_${언어}.txt`), 'utf8');
    assert.ok(대본.includes(`[훅] ${문구표[언어].title.join(' ')}`), `${언어} 대본 훅은 확정 문구 그대로`);
    assert.match(fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8'), new RegExp(`lang: '${언어.replace('-', '\\-')}'`));
    const bundle = 묶음.load(편);
    assert.equal(이야기관문.편형식판정(bundle.name, bundle.prep), '손글씨이름');
    assert.equal(이야기관문.대상(bundle).대상, false);
    assert.deepEqual(걸림(bundle), [], `${언어} slotTimeFindings`);
  }
});

test('손글씨이름 다국어 — 화면 문구표(LOCALE_UI)는 다섯 언어 모두 링크 synk.im/name · 우즈베크 ʻ(U+02BB) 그대로 · mn 기본 편은 lang · variant만 더한다', async () => {
  const { 화면문구읽기, 지원언어, 변주들 } = await 들이기(손글씨틀);
  const 표 = 화면문구읽기().LOCALE_UI;
  assert.deepEqual(Object.keys(표).sort(), ['en', 'ja', 'pt-BR', 'uz', 'vi']);
  for (const l of Object.keys(표)) assert.equal(표[l].link, 'synk.im/name', l);
  assert.ok(JSON.stringify(표.uz).includes('ʻ'), '우즈베크 오키나');
  assert.deepEqual([...지원언어], ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']);
  assert.deepEqual([...변주들], ['단독', 'TOP3', '뜻풀이']);
  const 원천글 = fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'name', 'locale.ts'), 'utf8');
  assert.ok(원천글.includes('VARIANT_BADGE') && 원천글.includes('LOCALE_UI'));
});

test('손글씨이름 변주 — TOP3(--이름들 세 개 · 1위가 마지막) · 뜻풀이(--뜻) · 잘못된 짝과 모르는 언어 · 변주 · 없는 장부는 멈춘다', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손변주');
  const 편1 = path.join(마케팅, 'LAB_손글씨이름_top3_mn_20261215');
  const r1 = 편세우기({ 편폴더: 편1, 변주: 'TOP3', 이름들: 'Номин,Хулан,Амина', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  assert.equal(r1.변주, 'TOP3');
  const 준비1 = JSON.parse(fs.readFileSync(path.join(편1, '게시', '준비.json'), 'utf8'));
  assert.equal(준비1.손글씨변주, 'TOP3');
  assert.equal(준비1.손글씨이름.이름들.length, 3);
  assert.equal(준비1.nameRequestPost, true);
  const 설정1 = fs.readFileSync(path.join(편1, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
  assert.match(설정1, /variant: 'TOP3'/);
  assert.match(설정1, /items: \[/);
  assert.ok(fs.existsSync(path.join(편1, 'remotion', 'src', 'name', 'Top3Film.tsx')));
  assert.equal(fs.existsSync(path.join(편1, 'remotion', 'src', 'name', 'Top3.tsx')), false, 'Top3.tsx는 Windows에서 top3.ts와 부딪힌다(GA1)');
  // 칸 시각은 원장 그대로 찍는다(12-16부터 한국 13시). 옛 09시로 옮기면 시각 안내가 나온다.
  assert.equal(r1.슬롯, '2026-12-16');
  assert.deepEqual(판시각들(준비1), Array(4).fill('2026-12-16T13:00:00+09:00'));
  assert.match(준비1.제목, /2026-12-16 13:00 칸/);
  assert.equal(r1.칸시각, '13:00(KST)');
  assert.equal(r1.여는장면, null, 'TOP3에는 여는 장면을 넣지 않는다');
  assert.doesNotMatch(설정1, /^  opening: /m);
  assert.deepEqual(걸림(묶음.load(편1)), []);
  시각바꾸기(편1, (t) => t.replace('T13:00', 'T09:00'));
  assert.deepEqual(걸림(묶음.load(편1)), 준비1.판.map((p) => '확인할 것:slot-time:' + p.계정));
  const 편2 = path.join(마케팅, 'LAB_손글씨이름_뜻_vi_20261215');
  편세우기({ 편폴더: 편2, 언어: 'vi', 변주: '뜻풀이', 이름: 'Anh', 뜻: 'ánh sáng', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
  const 준비2 = JSON.parse(fs.readFileSync(path.join(편2, '게시', '준비.json'), 'utf8'));
  assert.equal(준비2.손글씨변주, '뜻풀이');
  assert.equal(준비2.손글씨이름.뜻, 'ánh sáng');
  assert.match(fs.readFileSync(path.join(편2, 'remotion', 'src', 'name', 'config.ts'), 'utf8'), /meaning: 'ánh sáng'/);
  const 멈춤 = (o, re) => assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_손글씨이름_z_mn_20261215'), 마케팅폴더: 마케팅, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), ...o }), (e) => e instanceof 편틀오류 && re.test(e.message), JSON.stringify(o));
  멈춤({ 이름: 'Номин', 언어: 'ko' }, /언어/);
  멈춤({ 이름: 'Номин', 변주: 'TOP5' }, /변주/);
  멈춤({ 이름: 'Номин', 변주: 'TOP3' }, /--이름들/);
  멈춤({ 이름: 'Номин', 이름들: 'a,b,c' }, /TOP3에서만/);
  멈춤({ 이름: 'Номин', 뜻: 'x' }, /뜻풀이에서만/);
  // _mn_ 폴더를 --언어 vi로 세우면 폴더 언어 충돌로 먼저 멈춘다(GB9) — 없는 장부는 vi 폴더로 본다
  멈춤({ 다음이름: true, 언어: 'vi', 후보파일: path.join(마케팅, '없는장부.json'), 실행: true }, /언어 조각/);
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_손글씨이름_z_vi_20261215'), 마케팅폴더: 마케팅, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), 다음이름: true, 언어: 'vi', 후보파일: path.join(마케팅, '없는장부.json'), 실행: true }), (e) => e instanceof 편틀오류 && /장부/.test(e.message));
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_손글씨이름_z_mn_20261215')), false, '멈추면 아무것도 쓰지 않는다');
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_손글씨이름_z_vi_20261215')), false, '멈추면 아무것도 쓰지 않는다');
});

// ─────────────────────────────── 참여그래픽 · 댓글참여 ───────────────────────────────
const 참여틀 = path.join(REPO, 'docs', '마케팅', 'LAB_참여그래픽틀', '틀', '새편.mjs');
const 참여원천 = path.join(REPO, 'docs', '마케팅', 'LAB_참여그래픽틀', '틀', 'remotion');

test('참여그래픽틀 — 틀.json 다른틀 두 줄 등록 · 원천에 .gitignore · public/fonts · 바이너리 없음 · src는 UTF-8 글뿐', () => {
  const 틀 = 틀읽기();
  assert.equal(틀.다른틀.LAB_참여그래픽_, 'docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs');
  assert.equal(틀.다른틀.LAB_댓글참여_, 'docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs');
  assert.ok(다른틀찾기(틀, 'LAB_참여그래픽_mn_20261216'));
  assert.ok(다른틀찾기(틀, 'LAB_댓글참여_mn_20261217'));
  assert.equal(fs.existsSync(path.join(참여원천, '.gitignore')), false);
  assert.equal(fs.existsSync(path.join(참여원천, 'public')), false);
  assert.equal(fs.existsSync(path.join(참여원천, 'src', 'film')), false, '획순 엔진은 손글씨이름 틀 한 벌만 둔다');
  const 걷기 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? 걷기(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of 걷기(참여원천)) {
    assert.match(f, /\.(tsx?|json)$/, `글 파일만: ${path.relative(REPO, f)}`);
    const b = fs.readFileSync(f);
    assert.equal(b.includes(0), false, `NUL 없음: ${f}`);
    assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(b).length > 0, true);
  }
});

// 다섯 포맷을 모두 돌리는 시험용 시간표다. 실제 원장에는 몽골 금요일 낮 참여그래픽(생일한국이름만)뿐이고 댓글참여 칸은 없다.
function 댓글시험계정표() {
  const 표 = structuredClone(require('../docs/마케팅/sns-계정.json').accounts);
  for (const key of ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']) {
    표[key].dailyTimes = ['08:00', '20:00'];
    표[key].dailyFormats = ['손글씨이름', '이야기'];
    delete 표[key].dailyFormatKinds;
    표[key].dailyFormatsFrom = { 손글씨이름: '2026-12-08' };
    표[key].dailyHistory = 표[key].dailyHistory.filter((h) => h.before <= '2026-12-16'); // 시험 날짜(12-16~)가 뒤에 생긴 옛 시간표에 가리지 않게
    표[key].dailyWeekdayFormats = {
      mon: [null, '댓글참여'], tue: [null, '이야기'], wed: ['손글씨이름', '이야기'], thu: [null, '댓글참여'],
      fri: [null, '이야기'], sat: ['참여그래픽', '댓글참여'], sun: [null, '이야기'],
    };
  }
  for (const key of ['lab-vn-instagram', 'lab-vn-youtube', 'lab-jp-instagram', 'lab-jp-youtube', 'lab-uz-instagram', 'lab-uz-youtube', 'lab-br-youtube', 'lab-us-youtube']) {
    const 이전 = 표[key].dailyHistory.find((h) => h.before === '2026-12-16');
    표[key].dailyWeekdayFormats = 이전.dailyWeekdayFormats;
    표[key].dailyFormatsFrom = 이전.dailyFormatsFrom;
  }
  return 표;
}

const 참기본 = (마케팅) => ({ 계정표: 댓글시험계정표(), 마케팅폴더: 마케팅, 잠금폴더: 시험잠금, 기준건너뜀: true });

// 실제 원장에서 닫힌 칸도 미리 보기가 성공해야 안내 유무를 검사할 수 있다.
// CLI 자식에서만 계정표 파일을 읽을 때 이번 편 계정들의 시험용 시간표를 돌려준다.
const 시험시간표로더 = `data:text/javascript,${encodeURIComponent(`
  import fs from 'node:fs';
  import { 계정표파일 } from ${JSON.stringify(pathToFileURL(손글씨틀).href)};
  const 읽기 = fs.readFileSync;
  fs.readFileSync = (파일, ...옵션) => 파일 === 계정표파일 ? process.env.TEST_SNS_ACCOUNTS : 읽기(파일, ...옵션);
`)}`;

function 카드안내미리보기(틀, 편세우기, 편폴더, 옵션, 표시, 계정표) {
  const 마케팅폴더 = path.dirname(편폴더);
  const 편 = path.basename(편폴더);
  const 안내만 = (줄들) => 줄들.filter((줄) => 줄.includes('페이스북 본문과 틱톡 첫 댓글은 이름 카드 줄로'));
  const 결과 = 편세우기({ 편폴더, 마케팅폴더, 계정표, ...옵션 });
  assert.equal(결과.실행, false, 편);
  assert.deepEqual(안내만(결과.남은일), 표시 ? [카드안내] : [], 편);
  assert.equal(fs.existsSync(편폴더), false, 편);

  const 인자 = Object.entries(옵션).flatMap(([키, 값]) => [`--${키}`, 값]);
  const 명령 = [틀, 편폴더, '--마케팅폴더', 마케팅폴더, ...인자];
  const env = { ...process.env };
  if (계정표) {
    const accounts = Object.fromEntries(결과.준비.판.map(({ 계정 }) => [계정, 계정표[계정]]));
    env.TEST_SNS_ACCOUNTS = JSON.stringify({ accounts });
    명령.unshift('--import', 시험시간표로더);
  }
  const cli = spawnSync(process.execPath, 명령, { encoding: 'utf8', env });
  assert.ifError(cli.error);
  assert.equal(cli.status, 0, `${편} ${cli.stderr}`);
  assert.match(cli.stdout, /^미리 보기/, 편);
  assert.deepEqual(안내만(cli.stdout.split(/\r?\n/)), 표시 ? [`  - ${카드안내}`] : [], 편);
  assert.equal(fs.existsSync(편폴더), false, 편);
}

test('손글씨이름 미리 보기에서 몽골어 세 변주에만 이름 카드를 안내한다(함수와 CLI)', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손카드');
  const 세이름 = {
    mn: 'Номин,Хулан,Амина', vi: 'Anh,Bảo,Chi', ja: 'Suzuki,Tsubasa,Sakura',
    uz: 'Aziz,Bekzod,Dilnoza', 'pt-BR': 'Eliza,Eva,Alice', en: 'Abigail,Alexander,Amelia',
  };
  for (const [언어, 이름들] of Object.entries(세이름)) {
    for (const 변주 of ['단독', 'TOP3', '뜻풀이']) {
      const 편폴더 = path.join(마케팅, `LAB_손글씨이름_${변주}_${언어}_20261215`);
      const 입력 = 변주 === 'TOP3' ? { 이름들 } : { 이름: 이름들.split(',')[0] };
      카드안내미리보기(손글씨틀, 편세우기, 편폴더, { 언어, 변주, ...입력 }, 언어 === 'mn');
    }
  }
});

test('참여그래픽 미리 보기에서 몽골어 생일한국이름에만 이름 카드를 안내한다(함수와 CLI)', async () => {
  const { 편세우기, 포맷표 } = await 들이기(참여틀);
  const 마케팅 = 임시('참여카드');
  const 계정표 = 댓글시험계정표();
  for (const 언어 of ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']) {
    const 포맷들 = 언어 === 'mn' ? ['생일한국이름', '댓글한줄한글', '3초발음퀴즈', '댓글사연풀이', '참여한글퀴즈'] : ['생일한국이름'];
    for (const 포맷 of 포맷들) {
      const 편폴더 = path.join(마케팅, `LAB_${포맷표[포맷]}_${포맷}_${언어}_20261215`);
      const 표시 = 언어 === 'mn' && 포맷 === '생일한국이름';
      카드안내미리보기(참여틀, 편세우기, 편폴더, { 언어, 포맷 }, 표시, 표시 ? undefined : 계정표);
    }
  }
});

test('참여그래픽틀은 실제 원장에서 댓글참여와 해외 참여그래픽을 칸 없음으로 막는다', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(참여틀);
  const 마케팅폴더 = 임시('참여폐지');
  for (const 언어 of ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']) {
    for (const 형식 of 언어 === 'mn' ? ['댓글참여'] : ['참여그래픽', '댓글참여']) {
      const 편폴더 = path.join(마케팅폴더, `LAB_${형식}_${언어}_20261216`);
      assert.throws(() => 편세우기({ 편폴더, 마케팅폴더, 언어, 잠금폴더: 시험잠금, 기준건너뜀: true }),
        (e) => e instanceof 편틀오류 && e.message.includes(`「${형식}」 칸이 없다`), 편폴더);
      assert.equal(fs.existsSync(편폴더), false);
    }
  }
});

test('참여그래픽틀은 실제 원장의 몽골 금요일 낮 칸에 생일한국이름만 세운다(12-16에 그만둔 포맷은 막는다)', async () => {
  const { 편세우기, 편틀오류, 허용포맷, 다음포맷고르기 } = await 들이기(참여틀);
  const 마케팅폴더 = 임시('금요일생일');
  const 세움 = (이름, o = {}) => 편세우기({ 편폴더: path.join(마케팅폴더, 이름), 마케팅폴더, 잠금폴더: 시험잠금, 기준건너뜀: true, 실행: true, ...o });
  for (const 포맷 of ['댓글한줄한글', '3초발음퀴즈']) {
    assert.throws(() => 세움('LAB_참여그래픽_mn_20261222', { 포맷 }), (e) => e instanceof 편틀오류 && /생일한국이름만 세운다/.test(e.message), 포맷);
  }
  assert.equal(fs.existsSync(path.join(마케팅폴더, 'LAB_참여그래픽_mn_20261222')), false);
  const 첫 = 세움('LAB_참여그래픽_mn_20261222');
  assert.deepEqual([첫.포맷, 첫.슬롯], ['생일한국이름', '2026-12-25'], '12-25부터 열린 첫 금요일');
  assert.ok(첫.남은일.includes(카드안내));
  const 준비 = JSON.parse(fs.readFileSync(path.join(마케팅폴더, 'LAB_참여그래픽_mn_20261222', '게시', '준비.json'), 'utf8'));
  assert.ok(준비.판.length === 4 && 준비.판.every((p) => p.시각 === '2026-12-25T13:00:00+09:00'), JSON.stringify(준비.판.map((p) => p.시각)));
  const 둘 = 세움('LAB_참여그래픽_mn_20261229');
  assert.deepEqual([둘.포맷, 둘.슬롯], ['생일한국이름', '2027-01-01'], '두 번째 금요일도 다른 포맷으로 돌지 않는다');
  assert.ok(둘.남은일.some((x) => /앞 편.*표를 다시 내지 않는다/.test(x)), JSON.stringify(둘.남은일));
  assert.throws(() => 세움('LAB_참여그래픽_mn_20261224', { 슬롯: '2026-12-27' }), (e) => e instanceof 편틀오류, '일요일은 손글씨이름 칸');
  // 정한 계정이 없으면 예전처럼 모두 돌리고, 계정마다 다르면 겹치는 것만
  assert.equal(허용포맷(['a'], '참여그래픽', { a: {} }), null);
  assert.deepEqual(허용포맷(['a', 'b'], '참여그래픽', { a: { dailyFormatKinds: { 참여그래픽: ['생일한국이름', '3초발음퀴즈'] } }, b: { dailyFormatKinds: { 참여그래픽: ['3초발음퀴즈'] } } }), ['3초발음퀴즈']);
  assert.equal(다음포맷고르기('참여그래픽', [{ 포맷: '생일한국이름' }], { 허용: ['생일한국이름'] }), '생일한국이름');
});

test('참여그래픽틀은 시험용 시간표에서 몽골 토요일 09시와 해외 5개 언어 칸을 찾는다', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(참여틀);
  const 마케팅 = 임시('참여6');
  const 계정표 = 댓글시험계정표();
  // 계정 기대값은 틀의 언어계정 표를 베끼지 않는다(GD7)
  const 기대계정 = { mn: ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube'], vi: ['lab-vn-instagram', 'lab-vn-youtube'], ja: ['lab-jp-instagram', 'lab-jp-youtube'], uz: ['lab-uz-instagram', 'lab-uz-youtube'], 'pt-BR': ['lab-br-youtube'], en: ['lab-us-youtube'] };
  const 기대 = { mn: '2026-12-19T09:00:00+09:00', vi: '2026-12-18T13:00:00+07:00', ja: '2026-12-18T13:00:00+09:00', uz: '2026-12-18T13:00:00+05:00', 'pt-BR': '2026-12-18T13:00:00-03:00', en: '2026-12-18T21:00:00-05:00' };
  for (const [언어, 시각] of Object.entries(기대)) {
    const 편 = path.join(마케팅, `LAB_참여그래픽_${언어}_20261215`);
    const r = 편세우기({ 편폴더: 편, 언어, 계정표, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
    assert.equal(r.형식, '참여그래픽', '폴더 접두로 형식 추론');
    const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
    assert.equal(준비.형식, '참여그래픽');
    assert.equal(준비.참여포맷, r.포맷);
    assert.equal(준비.언어, 언어);
    assert.equal(준비.nameRequestPost, false);
    assert.equal(준비.작업실등록, 언어 === 'en' ? false : undefined);
    assert.deepEqual(준비.판.map((p) => p.계정), 기대계정[언어]);
    assert.deepEqual(판시각들(준비), 기대계정[언어].map(() => 시각), `${언어} ${판시각들(준비)}`);
    if (언어 === 'mn') assert.deepEqual(Object.keys(준비.빠진판), ['lab-telegram']);
    for (const 안 of ['remotion/src/play/config.ts', 'remotion/src/film/hangul.ts', 'remotion/.gitignore', 'remotion/public/fonts/SUIT-Variable.woff2', '기획.md', `검문/대본_${언어}.txt`]) assert.ok(fs.existsSync(path.join(편, ...안.split('/'))), `${언어} ${안}`);
    const bundle = 묶음.load(편);
    assert.equal(이야기관문.편형식판정(bundle.name, bundle.prep), '참여그래픽');
    assert.equal(이야기관문.대상(bundle).대상, false);
    assert.deepEqual(걸림({ ...bundle, accounts: 계정표 }), [], `${언어} slotTimeFindings`);
  }
  const 댓 = path.join(마케팅, 'LAB_댓글참여_mn_20261215');
  const r2 = 편세우기({ 편폴더: 댓, 계정표, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.equal(r2.형식, '댓글참여');
  assert.ok(['댓글사연풀이', '참여한글퀴즈'].includes(r2.포맷));
  const 댓준비 = JSON.parse(fs.readFileSync(path.join(댓, '게시', '준비.json'), 'utf8'));
  assert.ok(댓준비.판.every((p) => p.시각 === '2026-12-17T21:00:00+09:00'));
  const 댓묶음 = 묶음.load(댓);
  assert.equal(이야기관문.편형식판정(댓묶음.name, 댓묶음.prep), '댓글참여');
  assert.equal(이야기관문.대상(댓묶음).대상, false);
  assert.deepEqual(걸림({ ...댓묶음, accounts: 계정표 }), []);
  // 09:00 칸 편을 21:00으로 옮기면 칸 형식이 어긋난다
  시각바꾸기(path.join(마케팅, 'LAB_참여그래픽_mn_20261215'), (t) => t.replace('T09:00', 'T21:00'));
  assert.ok(걸림({ ...묶음.load(path.join(마케팅, 'LAB_참여그래픽_mn_20261215')), accounts: 계정표 }).some((x) => x.includes('slot-format-mismatch')));
  // 해외 계정에는 댓글참여 칸이 없다
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_댓글참여_vi_20261215'), 계정표, 언어: 'vi', 마케팅폴더: 마케팅, 잠금폴더: 시험잠금, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /댓글참여/.test(e.message));
});

test('참여그래픽틀 — 포맷 자동 로테이션: 직전 편과 겹치지 않고 가장 적게 쓴 포맷 · 형식 · 언어별로 따로 센다 · 다음 편과도 겹치지 않는다', async () => {
  const { 편세우기, 다음포맷고르기 } = await 들이기(참여틀);
  const 마케팅 = 임시('참여순번');
  const 세움 = (이름, o = {}) => 편세우기({ 편폴더: path.join(마케팅, 이름), ...참기본(마케팅), 실행: true, ...o }).포맷;
  const 참 = [세움('LAB_참여그래픽_mn_20261215'), 세움('LAB_참여그래픽_mn_20261226'), 세움('LAB_참여그래픽_mn_20270102'), 세움('LAB_참여그래픽_mn_20270109')];
  assert.deepEqual(참.slice(0, 3), ['생일한국이름', '댓글한줄한글', '3초발음퀴즈']);
  assert.notEqual(참[3], 참[2]);
  for (let i = 1; i < 참.length; i++) assert.notEqual(참[i], 참[i - 1]);
  // 다른 언어는 따로 센다
  assert.equal(세움('LAB_참여그래픽_vi_20261215', { 언어: 'vi' }), '생일한국이름');
  const 댓 = [세움('LAB_댓글참여_mn_20261215'), 세움('LAB_댓글참여_mn_20261218'), 세움('LAB_댓글참여_mn_20261221')];
  assert.deepEqual(댓, ['댓글사연풀이', '참여한글퀴즈', '댓글사연풀이']);
  // 빈 날 채우기 — 앞뒤 편 포맷을 모두 피한다
  assert.equal(다음포맷고르기('참여그래픽', [{ 포맷: '생일한국이름' }], { 다음편: { 포맷: '댓글한줄한글' } }), '3초발음퀴즈');
  assert.equal(다음포맷고르기('댓글참여', [{ 포맷: '댓글사연풀이' }], { 다음편: { 포맷: '참여한글퀴즈' } }), '참여한글퀴즈', '다 빠지면 직전만 뺀다');
});

test('참여그래픽틀 — --형식 · --포맷 · --언어 · 내용 옵션 검증과 명시 오류(아무것도 쓰지 않는다)', async () => {
  const { 편세우기, 편틀오류, 형식정하기, 내용정하기, 발음은행 } = await 들이기(참여틀);
  const 마케팅 = 임시('참여검증');
  const 편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  const 멈춤 = (o, re, 대상 = 편) => assert.throws(() => 편세우기({ 편폴더: 대상, ...참기본(마케팅), 실행: true, ...o }), (e) => e instanceof 편틀오류 && re.test(e.message), JSON.stringify(o));
  멈춤({ 언어: 'ko' }, /언어/);
  멈춤({ 형식: '이야기' }, /--형식/);
  멈춤({ 포맷: '노래퀴즈' }, /--포맷/);
  멈춤({ 형식: '댓글참여' }, /폴더 접두/);
  멈춤({ 포맷: '참여한글퀴즈' }, /댓글참여 형식/);
  멈춤({ 포맷: '생일한국이름', 한글: '안녕' }, /받지 않는다/);
  멈춤({ 포맷: '댓글한줄한글', 한글: 'hello' }, /완성형 한글/);
  멈춤({ 포맷: '댓글한줄한글', 한글: '하나 둘 셋 넷' }, /3어절/);
  멈춤({ 포맷: '3초발음퀴즈', 보기: '달|딸' }, /세 개/);
  멈춤({ 포맷: '3초발음퀴즈', 정답: '4' }, /정답/);
  멈춤({ 슬롯: '2026-12-10' }, /칸|열려|없/); // 몽골 참여그래픽은 12-11부터
  멈춤({}, /--형식/, path.join(마케팅, 'LAB_무엇_mn_20261215'));
  assert.equal(fs.existsSync(편), false);
  assert.equal(형식정하기({ 포맷: '참여한글퀴즈', 편이름: 'x' }), '댓글참여', '--포맷으로 형식 추론');
  const 내 = 내용정하기('3초발음퀴즈', {}, '2026-12-16');
  assert.equal(내.보기.length, 3);
  assert.ok(발음은행.some((x) => x.join() === 내.보기.join()));
  assert.ok([1, 2, 3].includes(내.정답));
  // 내용을 주면 config.ts에 들어가고, 빠진 칸은 남은 일로 알린다
  const r = 편세우기({ 편폴더: 편, ...참기본(마케팅), 포맷: '댓글한줄한글', 한글: '보고 싶어', 발음: 'bogo sipeo', 실행: true });
  const 설정 = fs.readFileSync(path.join(편, 'remotion', 'src', 'play', 'config.ts'), 'utf8');
  assert.match(설정, /korean: '보고 싶어'/);
  assert.match(설정, /format: '댓글한줄한글'/);
  assert.ok(r.남은일.some((x) => x.includes('--원문')), '빠진 댓글 원문');
});

test('참여그래픽틀 — 덮어쓰기 막기 · 같은 슬롯 충돌 · 미리 보기는 쓰지 않음 · 중간 실패는 되돌림 · 편 폴더 잠금', async () => {
  const { 편세우기, 편틀오류 } = await 들이기(참여틀);
  const { 잠금경로 } = await 들이기(손글씨틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 마케팅 = 임시('참여덮기');
  const 편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  const 기본 = { 편폴더: 편, ...참기본(마케팅) };
  const 미리 = 편세우기(기본);
  assert.equal(미리.실행, false);
  assert.equal(fs.existsSync(편), false, '미리 보기는 아무것도 쓰지 않는다');
  편세우기({ ...기본, 실행: true });
  const 옛준비 = fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8');
  assert.throws(() => 편세우기({ ...기본, 실행: true }), (e) => e instanceof 편틀오류 && /덮어쓰기/.test(e.message));
  assert.throws(() => 편세우기(기본), (e) => e instanceof 편틀오류 && /덮어쓰기/.test(e.message));
  assert.equal(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'), 옛준비);
  // 준비.json이 없고 다른 파일만 있어도 --실행은 멈춘다
  const 편2 = path.join(마케팅, 'LAB_참여그래픽_mn_20261220');
  fs.mkdirSync(편2);
  fs.writeFileSync(path.join(편2, '기획.md'), '손으로 쓴 기획');
  assert.ok(편세우기({ ...기본, 편폴더: 편2 }).덮어쓸것.includes('기획.md'));
  assert.throws(() => 편세우기({ ...기본, 편폴더: 편2, 실행: true }), (e) => e instanceof 편틀오류 && /이미 있는 파일/.test(e.message));
  assert.equal(fs.readFileSync(path.join(편2, '기획.md'), 'utf8'), '손으로 쓴 기획');
  // 같은 슬롯에 두 편을 세우지 않는다
  assert.throws(() => 편세우기({ ...기본, 편폴더: path.join(마케팅, 'LAB_참여그래픽_mn_20261215b'), 슬롯: '2026-12-19', 실행: true }), (e) => e instanceof 편틀오류 && /같은 슬롯/.test(e.message));
  // 덮어쓰기 중간 실패는 전부 되돌린다
  const 고리 = (안) => { if (안 === '게시/준비.json') throw new Error('시험 실패 주입'); };
  const 옛기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.throws(() => 편세우기({ ...기본, 포맷: '3초발음퀴즈', 덮어쓰기: true, 실행: true, 시험고리: 고리 }), /시험 실패 주입/);
  assert.equal(fs.readFileSync(path.join(편, '기획.md'), 'utf8'), 옛기획);
  assert.equal(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'), 옛준비);
  assert.deepEqual(남은임시(편), []);
  // --덮어쓰기면 다시 세운다
  assert.equal(편세우기({ ...기본, 포맷: '3초발음퀴즈', 덮어쓰기: true, 실행: true }).포맷, '3초발음퀴즈');
  // 편 폴더가 잠겨 있으면 멈추고 아무것도 쓰지 않는다
  const 편3 = path.join(마케팅, 'LAB_참여그래픽_mn_20261219');
  const 잠금 = OS잠금(잠금경로(편3, { 잠금폴더: 시험잠금 }), { 기다림ms: 0 });
  try {
    assert.throws(() => 편세우기({ ...기본, 편폴더: 편3, 실행: true, 잠금기다림ms: 50 }), (e) => e instanceof 편틀오류 && /잠그고/.test(e.message));
  } finally { 잠금.풀기(); }
  assert.equal(fs.existsSync(편3), false);
  // CLI — 덮어쓰기 없이 끝 코드 1
  const c = spawnSync(process.execPath, [참여틀, 편, '--마케팅폴더', 마케팅, '--기준건너뜀', '--실행'], { encoding: 'utf8' });
  assert.equal(c.status, 1);
  assert.match(c.stderr, /덮어쓰기/);
});

// ─────────────────────────────── 2026-12-09 Fable 검토 반영(P1-1 · P2-1 · P2-2) ───────────────────────────────
test('손글씨이름 hot — 원어에 있는 모음 음절(ja 스즈키 · vi 트)은 강조하지 않고 rulePlain, 음절이 실제로 늘어난 en 그레이스만 ruleHot · mn은 예전 그대로', async () => {
  const { 편세우기, 항목만들기, 이름정하기, 음절강조, 새음절인가, 화면문구읽기 } = await 들이기(손글씨틀);
  const 표 = 화면문구읽기().LOCALE_UI;
  const 항목 = (이름, 언어) => 항목만들기(이름정하기({ 이름, 언어 }), 언어);
  assert.deepEqual(항목('Suzuki', 'ja').강조, [false, false, false], 'ja Suzuki → 스즈키(す · ず · き 3 = 한글 3)');
  assert.deepEqual(항목('すずき', 'ja').강조, [false, false, false]);
  assert.deepEqual(항목('Tsubasa', 'ja').강조, [false, false, false], 'つ → 쓰');
  assert.deepEqual(항목('Thư', 'vi').강조, [false], 'vi Thư → 트(1 = 1)');
  assert.deepEqual(항목('Như', 'vi').강조, [false], 'vi Như → 느');
  const 그 = 항목('Grace', 'en');
  assert.equal(그.한글, '그레이스');
  assert.ok(그.원래음절.length < 그.음절.length);
  assert.ok(그.강조.some(Boolean), 'en Grace → 그레이스는 늘어난 음절을 강조');
  assert.equal(그.강조[2], false, '이는 강조하지 않는다');
  // mn은 새음절인가 그대로(회귀 없음)
  for (const n of ['Батбаяр', 'Анужин', 'Энхжин']) {
    const x = 항목(n, 'mn');
    assert.deepEqual(x.강조, x.음절.map(새음절인가), n);
    assert.deepEqual(음절강조({ 음절: x.음절, 원래음절: [], 조각: [] }, 'mn'), x.음절.map(새음절인가), n);
  }
  // 편 세우기 — config.ts hot · rule과 기획표 규칙 줄이 같은 판정을 쓴다
  const 마케팅 = 임시('손hot');
  const 세움 = (폴더, o) => { const 편 = path.join(마케팅, 폴더); 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), ...o }); return fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8'); };
  const 규칙글 = (줄) => `rule: [${줄.map((x) => `'${x.replace(/'/g, "\\'")}'`).join(', ')}]`;
  const ja = 세움('LAB_손글씨이름_스즈키_ja_20261215', { 언어: 'ja', 이름: 'Suzuki' });
  assert.match(ja, /\n {2}hot: \[false, false, false\],/);
  assert.ok(ja.includes(규칙글(표.ja.rulePlain)), 'ja rulePlain');
  const vi = 세움('LAB_손글씨이름_트_vi_20261215', { 언어: 'vi', 이름: 'Thư' });
  assert.match(vi, /\n {2}hot: \[false\],/);
  assert.ok(vi.includes(규칙글(표.vi.rulePlain)), 'vi rulePlain');
  const en = 세움('LAB_손글씨이름_그레이스_en_20261215', { 언어: 'en', 이름: 'Grace' });
  assert.match(en, /\n {2}hot: \[true, false, false, true\],/);
  assert.ok(en.includes(규칙글(표.en.ruleHot)), 'en ruleHot');
  // TOP3 각 항목도 같은 규칙
  const top = 세움('LAB_손글씨이름_top3_ja_20261216', { 언어: 'ja', 변주: 'TOP3', 이름들: 'Suzuki,Tsubasa,Sakura' });
  const 항목hot = [...top.matchAll(/name: '[^']+', (?:display: '[^']+', )?hangul: '[^']+', .*?hot: \[([^\]]*)\]/g)].map((m) => m[1]);
  assert.equal(항목hot.length, 3);
  assert.ok(항목hot.every((h) => !h.includes('true')), `TOP3 ja 항목 hot 모두 false: ${항목hot.join(' | ')}`);
  // mn 기본 편은 예전과 같다
  const mn = 세움('LAB_손글씨이름_바트바야르_mn_20261215', { 이름: 'Батбаяр' });
  assert.match(mn, /hot: \[false, true, false, false, true\]/);
});

test('손글씨이름 뜻풀이 — --덮어쓰기에서 --뜻을 생략하면 준비.json의 뜻을 지키고, 새 --뜻을 주면 바꾼다', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손뜻');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_안_vi_20261215');
  const 기본 = { 편폴더: 편, 언어: 'vi', 변주: '뜻풀이', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() };
  const 읽기 = () => ({ 준비: JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')), 설정: fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8') });
  편세우기({ ...기본, 이름: 'Anh', 뜻: 'ánh sáng' });
  assert.equal(읽기().준비.손글씨이름.뜻, 'ánh sáng');
  const r = 편세우기({ ...기본, 이름: 'Anh', 덮어쓰기: true });
  assert.equal(읽기().준비.손글씨이름.뜻, 'ánh sáng', '--뜻 없이 덮어써도 뜻이 남는다');
  assert.match(읽기().설정, /meaning: 'ánh sáng'/);
  assert.equal(r.남은일.some((x) => x.includes('--뜻')), false);
  // 언어 · 변주 · 이름을 생략한 덮어쓰기(준비.json에서 읽음)도 같다
  편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음(), 이름: 'Anh', 덮어쓰기: true });
  assert.equal(읽기().준비.손글씨이름.뜻, 'ánh sáng');
  // 새 --뜻은 바꾼다
  편세우기({ ...기본, 이름: 'Anh', 뜻: 'sáng sủa', 덮어쓰기: true });
  assert.equal(읽기().준비.손글씨이름.뜻, 'sáng sủa');
  // 다른 이름으로 다시 세우면 옛 이름의 뜻을 옮기지 않는다
  편세우기({ ...기본, 이름: 'Linh', 덮어쓰기: true });
  assert.equal(읽기().준비.손글씨이름.뜻, undefined);
});

test('Film.tsx fitSize — 전각(가나 · 한자 · 한글)은 1.0em으로 세어 740px 알약 안에 맞추고, 반각만 있는 글과 mn은 예전 값 그대로', () => {
  const 글 = fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src', 'name', 'Film.tsx'), 'utf8');
  const 줄 = (이름) => { const m = new RegExp(`^export const ${이름} = .*$`, 'm').exec(글); assert.ok(m, `Film.tsx ${이름}`); return m[0].replace(/^export /, '').replace(/\((\w+): (?:string|number)/g, '($1').replace(/, (\w+): (?:string|number)/g, ', $1'); };
  const 만들기 = (LANG) => new Function('LANG', `${줄('WIDE_CHAR')}\n${줄('textEm')}\n${줄('fitSize')}\nreturn { fitSize, textEm };`)(LANG);
  const { fitSize, textEm } = 만들기('ja');
  const 옛 = (text, base, max = 740) => Math.min(base, Math.floor(max / Math.max(1, [...text].length * 0.6)));
  const 일본어 = 'コメントに名前を書いてください、韓国語で書きます！';
  assert.ok([...일본어].length > 17);
  for (const [base, max] of [[44, 740], [46, 740], [44, 672], [34, 700]]) {
    const s = fitSize(일본어, base, max);
    assert.ok(s * [...일본어].length <= max, `전각 ${[...일본어].length}자 × ${s}px ≤ ${max}`);
    assert.ok(옛(일본어, base, max) * [...일본어].length > max, '예전 셈은 넘쳤다');
  }
  assert.equal(textEm('すずき'), 3);
  assert.equal(textEm('스즈키'), 3);
  assert.equal(textEm('Abc'), [...'Abc'].length * 0.6);
  // 반각(라틴 · 키릴 · 베트남어 덧표)만 있는 글은 예전과 같은 값
  for (const t of ['Write your name in the comments ↓', 'Viết tên bạn vào bình luận nhé ↓', 'Ismingizni izohda yozing ↓', 'Нэрээ сэтгэгдэлд бичээрэй ↓', 'x']) {
    for (const base of [34, 44, 46]) assert.equal(fitSize(t, base), 옛(t, base), t);
  }
  // mn은 늘 base
  assert.equal(만들기('mn').fitSize(일본어, 44), 44);
});

// ─────────────────────────────── 2026-12-09 GPT 6.2 Sol r1 반영(GA2~GA7 · GB2~GB9 · GC9) ───────────────────────────────
const 손기본 = () => ({ 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() });
const 준비읽기 = (편) => JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
const 손설정읽기 = (편) => fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'config.ts'), 'utf8');
const 항목이름들 = (설정) => [...설정.matchAll(/\{ name: '([^']+)'/g)].map((m) => m[1]);

test('GA2 — Root.tsx는 Film.tsx를 통째로 읽고(LANG · VARIANT 없으면 mn · 단독), 옛 Film.tsx 편 --보충은 Root만 채우고 변주 전용 파일은 채우지 않는다', async () => {
  const { 편세우기, 옛필름인가, 변주전용파일 } = await 들이기(손글씨틀);
  const 원천 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src');
  const 뿌리글 = fs.readFileSync(path.join(원천, 'Root.tsx'), 'utf8');
  assert.match(뿌리글, /import \* as NameFilm from '\.\/name\/Film';/);
  assert.doesNotMatch(뿌리글, /import \{[^}]*\b(LANG|VARIANT)\b[^}]*\} from '\.\/name\/Film'/, '이름 지정 import는 옛 Film.tsx와 섞이면 깨진다');
  assert.doesNotMatch(뿌리글, /from '\.\/name\/(Top3Film|Top3|top3)'/, 'Root는 Top3 파일을 직접 부르지 않는다(Film.tsx가 다시 내보낸다)');
  assert.match(뿌리글, /'LANG' in M && M\.LANG \? M\.LANG : 'mn'/);
  assert.match(뿌리글, /'VARIANT' in M && M\.VARIANT \? M\.VARIANT : '단독'/);
  const 필름글 = fs.readFileSync(path.join(원천, 'name', 'Film.tsx'), 'utf8');
  assert.match(필름글, /export \{ Top3Film \} from '\.\/Top3Film';/);
  assert.match(필름글, /export \{ TOP3_FRAMES \} from '\.\/top3';/);
  // Top3Film.tsx는 모듈 맨 위에서 Film.tsx 값을 쓰지 않는다(순환 import가 안전한 조건) — 맨 위 const는 컴포넌트뿐
  const 탑글 = fs.readFileSync(path.join(원천, 'name', 'Top3Film.tsx'), 'utf8');
  for (const m of 탑글.matchAll(/^(?:export )?const (\w+)/gm)) assert.match(탑글.slice(m.index, m.index + 200), /: React\.FC/, `Top3Film.tsx 맨 위 ${m[1]}은 컴포넌트`);
  // 옛 몽골 편 흉내: Film만 내보내는 옛 Film.tsx · 옛 Root.tsx를 지우고 변주 전용 파일 없음
  const 편 = path.join(임시('손옛편'), 'LAB_손글씨이름_훌란_mn_20261209');
  편세우기({ 편폴더: 편, 이름: 'Хулан', 실행: true, ...손기본() });
  const 옛필름 = "import React from 'react';\nexport const TXT = { hello: 'САЙН УУ' };\nexport const Film: React.FC = () => null;\n";
  fs.writeFileSync(path.join(편, 'remotion', 'src', 'name', 'Film.tsx'), 옛필름);
  for (const 안 of ['remotion/src/Root.tsx', ...변주전용파일]) fs.rmSync(path.join(편, ...안.split('/')));
  assert.equal(옛필름인가(path.join(편, 'remotion', 'src', 'name', 'Film.tsx')), true);
  assert.equal(옛필름인가(path.join(원천, 'name', 'Film.tsx')), false);
  const r = 편세우기({ 편폴더: 편, 보충: true, 실행: true, ...손기본() });
  assert.deepEqual(r.쓸것, ['remotion/src/Root.tsx'], '변주 전용 파일은 채우지 않는다');
  assert.ok(r.남은일.some((x) => x.includes('옛 Film.tsx')));
  assert.equal(fs.readFileSync(path.join(편, 'remotion', 'src', 'Root.tsx'), 'utf8'), 뿌리글);
  assert.equal(fs.readFileSync(path.join(편, 'remotion', 'src', 'name', 'Film.tsx'), 'utf8'), 옛필름, '옛 Film.tsx는 그대로');
  for (const 안 of 변주전용파일) assert.equal(fs.existsSync(path.join(편, ...안.split('/'))), false, 안);
});

test('GA3 · GA4 — 준비.json 없는 TOP3 편 --보충은 config.ts에서 변주 · 세 이름 · 슬롯을 되살리고, --슬롯 없는 --보충 · --덮어쓰기는 이미 정한 슬롯을 지킨다', async () => {
  const { 편세우기, 설정읽기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손되살림');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_top3_mn_20261215');
  편세우기({ 편폴더: 편, 변주: 'TOP3', 이름들: 'Номин,Хулан,Амина', 슬롯: '2026-12-23', 실행: true, ...손기본() });
  const 옛준비 = 준비읽기(편);
  assert.equal(옛준비.슬롯, '2026-12-23');
  const 읽음 = 설정읽기(손설정읽기(편));
  assert.equal(읽음.변주, 'TOP3');
  assert.equal(읽음.언어, 'mn');
  assert.equal(읽음.슬롯, '2026-12-23');
  assert.deepEqual(읽음.항목들.map((x) => x.이름), ['Номин', 'Хулан', 'Амина']);
  assert.deepEqual(읽음.항목들[0].음절, [...읽음.항목들[0].한글]);
  fs.rmSync(path.join(편, '게시', '준비.json'));
  const r = 편세우기({ 편폴더: 편, 보충: true, 실행: true, ...손기본() });
  assert.equal(r.변주, 'TOP3');
  assert.deepEqual(r.쓸것, ['게시/준비.json']);
  const 새준비 = 준비읽기(편);
  assert.equal(새준비.손글씨변주, 'TOP3');
  assert.equal(새준비.슬롯, '2026-12-23', 'config.ts slotDate를 지킨다');
  assert.deepEqual(새준비.손글씨이름.이름들.map((x) => x.이름), ['Номин', 'Хулан', 'Амина']);
  assert.deepEqual(새준비.손글씨이름.이름들, 옛준비.손글씨이름.이름들);
  // GA4 — vi 편: 폴더 20261215 · --슬롯 2026-12-23(수)으로 세운 뒤 --슬롯 없이 다시 세워도 12-23(자동이면 12-16)
  const 베 = path.join(마케팅, 'LAB_손글씨이름_안_vi_20261215');
  편세우기({ 편폴더: 베, 언어: 'vi', 이름: 'Anh', 슬롯: '2026-12-23', 실행: true, ...손기본() });
  assert.equal(준비읽기(베).슬롯, '2026-12-23');
  assert.equal(편세우기({ 편폴더: 베, 이름: 'Anh', 덮어쓰기: true, 실행: true, ...손기본() }).슬롯, '2026-12-23', '--덮어쓰기');
  assert.ok(준비읽기(베).판.every((p) => p.시각.startsWith('2026-12-23T')));
  fs.rmSync(path.join(베, 'remotion', 'src', 'lib', 'fonts.ts'));
  assert.equal(편세우기({ 편폴더: 베, 보충: true, 실행: true, ...손기본() }).슬롯, '2026-12-23', '--보충');
  // 준비.json이 없으면 config.ts slotDate
  fs.rmSync(path.join(베, '게시', '준비.json'));
  assert.equal(편세우기({ 편폴더: 베, 보충: true, 실행: true, ...손기본() }).슬롯, '2026-12-23', 'config.ts slotDate');
  // 명시 --슬롯은 바꾼다
  assert.equal(편세우기({ 편폴더: 베, 이름: 'Anh', 슬롯: '2026-12-30', 덮어쓰기: true, 실행: true, ...손기본() }).슬롯, '2026-12-30');
});

test('GA5 · GC9 — TOP3 --다음이름은 장부의 검문 표기를 그대로 쓰고(다시 세워도 · 준비.json 없이 보충해도), 요청 1위가 마지막에 온다', async () => {
  const { 편세우기, 이름정하기 } = await 들이기(손글씨틀);
  assert.equal(이름정하기({ 이름: 'Батбаяр' }).한글, '바트바야르', '기본 변환은 바트바야르');
  const 뿌리 = 임시('손검문');
  const 마케팅 = path.join(뿌리, '마케팅');
  fs.mkdirSync(마케팅);
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Батбаяр', 한글: '바트바야', 음절: ['바', '트', '바', '야'], 요청수: 12, 첫요청일: '2026-12-07', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Номин', 한글: '노민', 음절: ['노', '민'], 요청수: 8, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'], 요청수: 5, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Амина', 한글: '아미나', 음절: ['아', '미', '나'], 요청수: 1, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
  ]);
  const 편 = path.join(마케팅, 'LAB_손글씨이름_top3_mn_20261215');
  const 기본 = { 편폴더: 편, 변주: 'TOP3', 다음이름: true, 후보파일: 장부, 마케팅폴더: 마케팅, 실행: true, ...손기본() };
  const 확인 = (뜻) => {
    const 준비 = 준비읽기(편);
    // GC9 — 쓰는 순서는 3위 → 2위 → 1위(요청 1위 Батбаяр가 마지막 「1」)
    assert.deepEqual(준비.손글씨이름.이름들.map((x) => x.이름), ['Хулан', 'Номин', 'Батбаяр'], `${뜻} 준비.json 차례`);
    assert.deepEqual(항목이름들(손설정읽기(편)), ['Хулан', 'Номин', 'Батбаяр'], `${뜻} config.ts items 차례`);
    const 바 = 준비.손글씨이름.이름들[2];
    assert.equal(바.한글, '바트바야', `${뜻} 검문 표기`);
    assert.deepEqual(바.음절, ['바', '트', '바', '야']);
    assert.match(손설정읽기(편), /name: 'Батбаяр', hangul: '바트바야', syllables: \['바', '트', '바', '야'\]/);
  };
  const r = 편세우기(기본);
  assert.deepEqual(r.항목들.map((x) => x.이름), ['Хулан', 'Номин', 'Батбаяр']);
  확인('처음');
  편세우기({ ...기본, 덮어쓰기: true });
  확인('--덮어쓰기 --다음이름');
  편세우기({ ...기본, 다음이름: false, 이름들: 'Хулан,Номин,Батбаяр', 덮어쓰기: true });
  확인('--덮어쓰기 --이름들(같은 이름)');
  fs.rmSync(path.join(편, '게시', '준비.json'));
  편세우기({ 편폴더: 편, 보충: true, 실행: true, ...손기본() });
  확인('준비.json 없이 --보충');
  // 단독 편도 같은 이름으로 다시 세우면 저장된 표기를 지킨다
  const 단 = path.join(마케팅, 'LAB_손글씨이름_바트바야_mn_20261216');
  편세우기({ 편폴더: 단, 이름: 'Батбаяр', 한글: '바트바야', 실행: true, ...손기본() });
  assert.equal(편세우기({ 편폴더: 단, 이름: 'Батбаяр', 덮어쓰기: true, 실행: true, ...손기본() }).한글, '바트바야');
  // --이름들 직접 입력(새 편)은 각자 변환 · 차례 그대로
  const 직 = path.join(마케팅, 'LAB_손글씨이름_top3b_mn_20261217');
  편세우기({ 편폴더: 직, 변주: 'TOP3', 이름들: 'Амина,Номин,Хулан', 실행: true, ...손기본() });
  assert.deepEqual(준비읽기(직).손글씨이름.이름들.map((x) => x.이름), ['Амина', 'Номин', 'Хулан']);
  assert.deepEqual(항목이름들(손설정읽기(직)), ['Амина', 'Номин', 'Хулан']);
});

test('GA6 · GA7 — 원어 모음이 맞닿은 음절은 강조하지 않고(Phương → 프엉 모두 false), en 갈림 모음은 두 음절로 센다(Mia · Liam · Noah)', async () => {
  const { 항목만들기, 이름정하기, 라틴음절, 음절강조 } = await 들이기(손글씨틀);
  const 항목 = (이름, 언어) => 항목만들기(이름정하기({ 이름, 언어 }), 언어);
  const 프 = 항목('Phương', 'vi');
  assert.equal(프.한글, '프엉');
  assert.deepEqual(프.강조, [false, false], '프는 ươ 모음 조각에 붙어 있다 — 후보로 되돌리지 않는다');
  assert.deepEqual(음절강조({ 음절: ['프', '엉'], 원래음절: ['Phương'], 조각: ['phươ', 'ng'] }, 'vi'), [false, false]);
  assert.deepEqual(항목('Grace', 'en').강조, [true, false, false, true]);
  const 기대 = { Mia: ['Mi', 'a'], Liam: ['Li', 'am'], Noah: ['No', 'ah'], Olivia: ['O', 'li', 'vi', 'a'], Grace: ['Grace'], Emma: ['Em', 'ma'] };
  for (const [이름, 음절] of Object.entries(기대)) assert.deepEqual(라틴음절(이름, 'en'), 음절, 이름);
  assert.equal(항목('Mia', 'en').원래음절.length, 2);
  // 다른 언어는 그대로(갈림 모음 규칙은 en만)
  assert.deepEqual(라틴음절('Maria', 'pt-BR'), ['Ma', 'ria']);
});

test('GB2 · GB9 — --원문 · --풀이 · --한글 · --발음 · --보기의 이메일 · 링크 · @핸들 · 전화번호와 줄바꿈 · 단독 CR · 제어문자는 멈춘다(아무것도 쓰지 않는다)', async () => {
  const { 편세우기, 편틀오류, 내용정하기, 설정글 } = await 들이기(참여틀);
  const 마케팅 = 임시('참개인');
  const 편 = path.join(마케팅, 'LAB_댓글참여_mn_20261215');
  const 멈춤 = (o, re) => assert.throws(() => 편세우기({ 편폴더: 편, ...참기본(마케팅), 실행: true, ...o }), (e) => e instanceof 편틀오류 && re.test(e.message), JSON.stringify(o));
  const 사연 = { 포맷: '댓글사연풀이', 한글: '괜찮아요', 풀이: 'Зүгээр ээ' };
  멈춤({ ...사연, 원문: 'How do I say hello? My email is learner@example.com.' }, /이메일/);
  멈춤({ ...사연, 원문: 'see https://example.com/x' }, /링크/);
  멈춤({ ...사연, 원문: 'visit www.example.com' }, /링크/);
  멈춤({ ...사연, 원문: 'ask @learner_01 please' }, /@핸들/);
  멈춤({ ...사연, 원문: '@learner_01 hi' }, /@핸들/);
  멈춤({ ...사연, 원문: 'call 010-1234-5678' }, /전화번호/);
  멈춤({ ...사연, 원문: 'call +97699112233' }, /전화번호/);
  멈춤({ ...사연, 원문: 'my number 99112233 4455' }, /전화번호/);
  멈춤({ ...사연, 원문: 'ok', 풀이: 'mail me a@b.mn' }, /이메일/);
  멈춤({ 포맷: '참여한글퀴즈', 한글: '사랑', 보기: 'love|http://x.io|hate', 정답: '1' }, /링크/);
  멈춤({ 포맷: '참여한글퀴즈', 한글: '사랑', 보기: 'yes\rplease|no|maybe', 정답: '1' }, /한 줄/);
  멈춤({ ...사연, 원문: 'line\u2028two' }, /한 줄/);
  멈춤({ ...사연, 원문: 'tab\there' }, /한 줄/);
  멈춤({ ...사연, 원문: 'bell\u0007' }, /한 줄/);
  멈춤({ ...사연, 원문: 'cr\rmid' }, /한 줄/);
  assert.equal(fs.existsSync(편), false);
  assert.throws(() => 내용정하기('댓글한줄한글', { 한글: '안녕', 발음: 'annyeong @handle_x' }), /@핸들/);
  // 이메일 아닌 @ · 짧은 숫자는 지나간다
  assert.equal(내용정하기('댓글사연풀이', { 한글: '괜찮아요', 원문: 'I am 20 years old @ home', 풀이: 'ok' }).원문, 'I am 20 years old @ home');
  // 설정글은 검증 밖 값이어도 제어문자를 \uXXXX로 적는다(TS 글자가 깨지지 않는다)
  const 글 = 설정글({ 언어: 'mn', 형식: '댓글참여', 포맷: '댓글사연풀이', 슬롯: '2026-12-17', 내용: { 한글: '', 발음: '', 원문: "a\rb\u2028c'd", 풀이: '', 보기: ['x\ny'], 정답: null } });
  assert.equal(/[\r\u2028]/.test(글), false);
  assert.match(글, /local: 'a\\u000db\\u2028c\\'d'/);
  assert.match(글, /options: \['x\\u000ay'\]/);
});

test('GB3 — 생일한국이름 표는 6성 × 10이름 다대일이라 이름 하나에 생일이 5~8일 겹친다(12-20 강수아 = 6-10 · 6-20 · 6-30 · 12-10 · 12-30)', async () => {
  const { 달표, 날표, 성표, 이름표, 생일이름, 편세우기 } = await 들이기(참여틀);
  assert.equal(달표.length, 12);
  assert.equal(날표.length, 31);
  assert.equal(new Set(달표).size, 6);
  assert.equal(new Set(날표).size, 10);
  for (let m = 1; m <= 12; m++) assert.equal(달표[m - 1], 성표[(m - 1) % 6], `${m}월`);
  for (let d = 1; d <= 31; d++) assert.equal(날표[d - 1], 이름표[(d - 1) % 10], `${d}일`);
  assert.equal(생일이름(12, 20), '강수아');
  const 날수 = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const 모음 = new Map();
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 날수[m - 1]; d++) { const n = 생일이름(m, d); 모음.set(n, [...(모음.get(n) || []), `${m}-${d}`]); }
  assert.equal(모음.size, 60);
  // 2월에는 30일이 없어 2 · 8월 + 끝자리 0(이수아)만 5일 — 그래도 이름 하나가 한 날짜로 풀리지 않는다
  for (const [n, 날들] of 모음) assert.ok(날들.length >= (n === '이수아' ? 5 : 6), `${n}: ${날들.length}일`);
  assert.equal(모음.get('강수아').length, 6);
  for (const d of ['6-10', '6-20', '6-30', '12-10', '12-20', '12-30']) assert.ok(모음.get('강수아').includes(d), d);
  // 편 config.ts와 틀 기본 config.ts도 같은 표
  const 마케팅 = 임시('참생일');
  const 편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  assert.equal(편세우기({ 편폴더: 편, ...참기본(마케팅), 포맷: '생일한국이름', 실행: true }).포맷, '생일한국이름');
  const 줄 = (글, 열쇠) => [...new RegExp(`${열쇠}: \\[([^\\]]*)\\]`).exec(글)[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
  for (const 글 of [fs.readFileSync(path.join(편, 'remotion', 'src', 'play', 'config.ts'), 'utf8'), fs.readFileSync(path.join(참여원천, 'src', 'play', 'config.ts'), 'utf8')]) {
    assert.deepEqual(줄(글, 'months'), [...달표]);
    assert.deepEqual(줄(글, 'days'), [...날표]);
  }
  // copy.ts 확정 문구표는 건드리지 않았다(이 반영은 표 값만 바꾼다)
  assert.match(fs.readFileSync(path.join(참여원천, 'src', 'play', 'copy.ts'), 'utf8'), /생일한국이름: \{/);
});

test('GB4 — 이미 예약됨 · 게시됨인 편은 두 편틀 모두 --덮어쓰기로도 다시 세우지 않는다(준비.json 상태 · 판 상태 · 게시결과.json)', async () => {
  const 참 = await 들이기(참여틀);
  const 손 = await 들이기(손글씨틀);
  const 마케팅 = 임시('게시막기');
  const 참편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  const 손편 = path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261215');
  const 참세움 = (o = {}) => 참.편세우기({ 편폴더: 참편, ...참기본(마케팅), 실행: true, ...o });
  const 손세움 = (o = {}) => 손.편세우기({ 편폴더: 손편, 이름: 'Номин', 실행: true, ...손기본(), ...o });
  참세움();
  손세움();
  const 고치기 = (편, f) => { const p = path.join(편, '게시', '준비.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); f(j); fs.writeFileSync(p, JSON.stringify(j, null, 2)); };
  const 경우들 = [
    ['준비.json 상태 예약됨', (편) => 고치기(편, (j) => { j.상태 = '예약됨'; })],
    ['판 하나 게시됨', (편) => 고치기(편, (j) => { j.상태 = '제작 중'; j.판[0].상태 = '게시됨'; })],
    ['게시결과.json 예약됨', (편) => { 고치기(편, (j) => { delete j.판[0].상태; }); fs.writeFileSync(path.join(편, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '예약됨', 시각: '2026-12-16T14:00:00+09:00' }] })); }],
    ['깨진 게시결과.json', (편) => fs.writeFileSync(path.join(편, '게시', '게시결과.json'), '{ 깨짐')],
  ];
  for (const [뜻, 만들기] of 경우들) {
    for (const [편, 세움, 모듈] of [[참편, 참세움, 참], [손편, 손세움, 손]]) {
      만들기(편);
      const 옛 = fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8');
      assert.throws(() => 세움({ 덮어쓰기: true }), (e) => e instanceof 모듈.편틀오류 && /예약 · 게시/.test(e.message), `${뜻} ${path.basename(편)}`);
      assert.equal(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'), 옛, `${뜻} 그대로`);
    }
  }
  // 게시 기록이 없으면 --덮어쓰기는 된다
  for (const 편 of [참편, 손편]) { fs.rmSync(path.join(편, '게시', '게시결과.json')); 고치기(편, (j) => { j.상태 = '제작 중'; for (const p of j.판) delete p.상태; }); }
  assert.equal(참세움({ 덮어쓰기: true }).실행, true);
  assert.equal(손세움({ 덮어쓰기: true }).실행, true);
});

test('GB5 · GB6 — 깨진 준비.json은 멈추고, 표준 접두가 아닌 폴더 · 다른 편이 쥔 같은 슬롯은 --덮어쓰기여도 멈춘다(자기 자신 덮어쓰기는 된다)', async () => {
  const { 편세우기, 편틀오류, 참여편목록 } = await 들이기(참여틀);
  const 마케팅 = 임시('참충돌');
  const 세움 = (이름, o = {}) => 편세우기({ 편폴더: path.join(마케팅, 이름), ...참기본(마케팅), 실행: true, ...o });
  const 멈춤 = (이름, o, re) => assert.throws(() => 세움(이름, o), (e) => e instanceof 편틀오류 && re.test(e.message), `${이름} ${JSON.stringify(o)}`);
  // GB6 — 비표준 접두
  멈춤('겨울참여_mn_20261215', { 형식: '참여그래픽' }, /LAB_참여그래픽_으로 시작/);
  멈춤('겨울참여_mn_20261215', { 포맷: '참여한글퀴즈', 한글: '사랑', 보기: 'a|b|c', 정답: '1' }, /LAB_댓글참여_으로 시작/);
  assert.equal(fs.existsSync(path.join(마케팅, '겨울참여_mn_20261215')), false);
  // GB6 — 다른 편이 같은 슬롯
  세움('LAB_참여그래픽_mn_20261215');
  멈춤('LAB_참여그래픽_mn_20261215b', { 슬롯: '2026-12-19' }, /같은 슬롯/);
  멈춤('LAB_참여그래픽_mn_20261215b', { 슬롯: '2026-12-19', 덮어쓰기: true }, /같은 슬롯/);
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_참여그래픽_mn_20261215b')), false);
  assert.equal(세움('LAB_참여그래픽_mn_20261215', { 덮어쓰기: true }).슬롯, '2026-12-19', '자기 자신은 다시 세운다');
  // 다른 언어 · 다른 형식은 같은 날이어도 따로
  assert.equal(세움('LAB_참여그래픽_vi_20261215', { 언어: 'vi' }).언어, 'vi');
  // GB5 — 다른 편의 깨진 준비.json
  const 깨진 = path.join(마케팅, 'LAB_참여그래픽_mn_20261210');
  fs.mkdirSync(path.join(깨진, '게시'), { recursive: true });
  fs.writeFileSync(path.join(깨진, '게시', '준비.json'), '{ "슬롯": "2026-12-18", ');
  멈춤('LAB_참여그래픽_mn_20261217', {}, /깨진 준비\.json/);
  멈춤('LAB_참여그래픽_mn_20261217', { 덮어쓰기: true }, /깨진 준비\.json/);
  assert.throws(() => 참여편목록(마케팅), (e) => e instanceof 편틀오류 && /LAB_참여그래픽_mn_20261210/.test(e.message));
  fs.writeFileSync(path.join(깨진, '게시', '준비.json'), '[1, 2]');
  멈춤('LAB_참여그래픽_mn_20261217', {}, /깨진 준비\.json/);
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_참여그래픽_mn_20261217')), false);
});

test('GB7 · GB8 — 3초발음퀴즈는 음성필수 · 남은일 첫 줄 [필수], Film.tsx는 vo.ko 없으면 렌더를 멈추고, 화면 한국어는 문장부호까지 원문 그대로', async () => {
  const { 편세우기, 음성필수줄 } = await 들이기(참여틀);
  const 마케팅 = 임시('참음성');
  const 편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  const r = 편세우기({ 편폴더: 편, ...참기본(마케팅), 포맷: '3초발음퀴즈', 실행: true });
  assert.equal(r.남은일[0], 음성필수줄);
  assert.equal(r.남은일[0], '[필수] 3초발음퀴즈 정답 발음 오디오(remotion/public/vo/ko.wav) 배치 및 config.ts vo.ko 설정 전 렌더·게시 금지');
  assert.equal(준비읽기(편).음성필수, true);
  assert.match(fs.readFileSync(path.join(편, '기획.md'), 'utf8'), /\[필수\] 정답 발음 소리/);
  const 다른 = 편세우기({ 편폴더: path.join(마케팅, 'LAB_참여그래픽_mn_20261220'), ...참기본(마케팅), 포맷: '생일한국이름', 실행: true });
  assert.equal(다른.남은일.includes(음성필수줄), false);
  assert.equal(준비읽기(path.join(마케팅, 'LAB_참여그래픽_mn_20261220')).음성필수, undefined);
  const 필름 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'Film.tsx'), 'utf8');
  assert.match(필름, /if \(CONFIG\.format === '3초발음퀴즈' && !CONFIG\.vo\.ko\) throw new Error\(VOICE_REQUIRED_ERROR\);/);
  assert.match(필름, /3초발음퀴즈는 정답 발음 오디오\(vo\.ko\)가 필요합니다 — 음성 파일을 배치한 뒤 렌더하세요\./);
  // GB8 — 획순은 한글 음절만, 완성 문구는 원문(KOREAN_TEXT)
  const 시간표 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'timeline.ts'), 'utf8');
  assert.match(시간표, /export const KOREAN_TEXT = CONFIG\.korean\.trim\(\);/);
  assert.match(시간표, /\[\.\.\.w\]\.filter\(\(c\) => HANGUL\.test\(c\)\)/, '획순에는 한글 음절만');
  assert.match(필름, /\{KOREAN_TEXT\}<\/div>/, 'Write 장면이 원문을 보인다');
  assert.match(필름, /const ko = KOREAN_TEXT;/);
  // 편 config.ts에는 문장부호가 그대로 들어간다 — 「괜찮아요?」와 「괜찮아요.」가 다른 화면
  const 물음 = path.join(마케팅, 'LAB_참여그래픽_mn_20261227');
  편세우기({ 편폴더: 물음, ...참기본(마케팅), 포맷: '댓글한줄한글', 한글: '괜찮아요?', 원문: 'Are you okay?', 실행: true });
  assert.match(fs.readFileSync(path.join(물음, 'remotion', 'src', 'play', 'config.ts'), 'utf8'), /korean: '괜찮아요\?'/);
});

// ─────────────────────────────── 2026-12-09 핵심 등급(카본 high · GPT 6.2 아스트라 xhigh) 반영 — Worker 5A ───────────────────────────────
const 손원천 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src');
const 손글 = (안) => fs.readFileSync(path.join(손원천, ...안.split('/')), 'utf8');
const 잠깐 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const 손오류 = (re) => (e) => e && e.constructor && e.constructor.name === '편틀오류' && re.test(e.message);

test('GA1 — TOP3 화면은 Top3Film.tsx(Top3.tsx 삭제) · 확장자를 뺀 이름이 대소문자 무시로 겹치지 않는다(Windows top3.ts 충돌 없음)', async () => {
  const { 틀파일들, 변주전용파일 } = await 들이기(손글씨틀);
  assert.ok(틀파일들.includes('src/name/Top3Film.tsx'));
  assert.ok(!틀파일들.includes('src/name/Top3.tsx'));
  assert.ok(변주전용파일.includes('remotion/src/name/Top3Film.tsx') && !변주전용파일.includes('remotion/src/name/Top3.tsx'));
  assert.equal(fs.existsSync(path.join(손원천, 'name', 'Top3.tsx')), false);
  for (const 안 of 틀파일들) assert.ok(fs.existsSync(path.join(손원천, '..', ...안.split('/'))), 안);
  // 같은 폴더에서 확장자를 뺀 이름(TypeScript가 './x'로 찾는 이름)이 대소문자 무시로 둘이면 NTFS에서 엉킨다
  const 걷기 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [d, ...걷기(path.join(d, e.name))] : [])).concat([d]);
  for (const d of new Set(걷기(손원천))) {
    const 이름들 = fs.readdirSync(d).map((x) => x.replace(/\.(tsx?|jsx?|json)$/, '').toLowerCase());
    assert.equal(new Set(이름들).size, 이름들.length, `${path.relative(REPO, d)}: ${이름들.join(', ')}`);
  }
  assert.match(손글('name/Film.tsx'), /^export \{ Top3Film \} from '\.\/Top3Film';$/m);
  assert.doesNotMatch(손글('name/Film.tsx'), /from '\.\/Top3'/);
});

test('GA2 · A1 — 일본어 원명은 화면 글자 수(りょう = 3)로 세고, en · pt-BR 확정 문구는 1이면 단수(나머지 문구 그대로)', async () => {
  const { 화면문구읽기 } = await 들이기(손글씨틀);
  const 필름 = 손글('name/Film.tsx');
  assert.match(필름, /three: LOC\.origSyl\(LANG === 'ja' \? \[\.\.\.NAME\.mn\]\.length : NAME\.mnSyl\.length\)/);
  assert.match(손글('name/Top3Film.tsx'), /sylLines\(LANG === 'ja' \? \[\.\.\.\(x\.item\.display \?\? x\.item\.name\)\]\.length : x\.item\.origSyllables\.length,/);
  assert.equal([...'りょう'].length, 3, 'りょう는 3글자(요음 묶음 [りょ, う]은 2)');
  const L = 화면문구읽기().LOCALE_UI;
  assert.equal(L.en.origSyl(1), 'In English: 1 syllable');
  assert.equal(L.en.origSyl(3), 'In English: 3 syllables');
  assert.equal(L.en.koSyl(1), '→ In Hangul: 1 block!');
  assert.equal(L.en.koSyl(2), '→ In Hangul: 2 blocks!');
  assert.equal(L['pt-BR'].origSyl(1), 'Em português 1 sílaba');
  assert.equal(L['pt-BR'].origSyl(4), 'Em português 4 sílabas');
  assert.equal(L['pt-BR'].koSyl(1), '→ Em Hangul 1 bloco!');
  assert.equal(L['pt-BR'].koSyl(3), '→ Em Hangul 3 blocos!');
  // 나머지 언어 문구는 그대로
  assert.equal(L.vi.origSyl(1), 'Tiếng Việt 1 âm tiết');
  assert.equal(L.ja.origSyl(3), '日本語 3文字');
  assert.equal(L.uz.koSyl(2), '→ Hangulda 2 boʻgʻin!');
});

test('A2 · A4 · GA4 · GA5 — top3.ts: TOP3만 items 3개 강제 · 첫 칸은 훅 뒤 · 음절 소리 기본값으로 NaN 차단 · 끝 길이는 링크 + 2.6초 이상', () => {
  const 글 = 손글('name/top3.ts');
  assert.match(글, /if \(CONFIG\.variant === 'TOP3' && \(!Array\.isArray\(CONFIG\.items\) \|\| CONFIG\.items\.length !== 3\)\) throw new Error\('TOP3 변주는 items 3개가 필요합니다'\);/);
  assert.match(글, /const start = i === 0 \? Math\.max\(1\.6, hookEnd \+ 0\.15\) : cursor;/);
  assert.match(글, /sylVo\[k - 1\] \?\? 0\.45/);
  assert.match(글, /const sylVo = n\.sylX\.map\(/, '소리 길이는 실제 획 음절 수 기준');
  assert.match(글, /total: Math\.ceil\(Math\.max\(cta \+ CONFIG\.vo\.cta \+ 0\.65, end \+ 2\.6\) \* 2\) \/ 2/);
  // 끝 길이 셈 재현 — 짧은 vo.cta(1.0초)에서도 링크(end + 2.0) 뒤까지 간다
  const 끝 = (end, voCta) => Math.ceil(Math.max(end + 0.15 + voCta + 0.65, end + 2.6) * 2) / 2;
  assert.ok(끝(15, 1.0) >= 15 + 2.6);
  assert.equal(끝(15, 4.0), Math.ceil((15 + 0.15 + 4.0 + 0.65) * 2) / 2, '긴 vo.cta는 예전 셈 그대로');
});

test('A3 · A5 · GA3 — fitSize는 mn도 좁은 폭(672)에서 줄이고, 이름표 머리 글은 한 줄 · 폭 맞춤, timeline.ts는 display 없는 옛 NameConfig와도 맞는다', () => {
  const 글 = 손글('name/Film.tsx');
  const 줄 = (이름) => { const m = new RegExp(`^export const ${이름} = .*$`, 'm').exec(글); assert.ok(m, 이름); return m[0].replace(/^export /, '').replace(/\((\w+): (?:string|number)/g, '($1').replace(/, (\w+): (?:string|number)/g, ', $1'); };
  const 만들기 = (LANG) => new Function('LANG', `${줄('WIDE_CHAR')}\n${줄('textEm')}\n${줄('fitSize')}\nreturn fitSize;`)(LANG);
  const mn = 만들기('mn');
  const 긴몽골 = 'Мөнх-Эрдэнэ → 뭉흐에르데네 Мөнх-Эрдэнэ';
  assert.equal(mn(긴몽골, 44), 44, 'mn 기본 폭(740) 알약은 예전 그대로');
  assert.ok(mn(긴몽골, 44, 672) < 44, 'mn도 좁은 폭(뜻 카드 672)에서는 줄인다');
  assert.ok(mn(긴몽골, 44, 672) * (긴몽골.length * 0.6) <= 672 + 1);
  assert.match(글, /fontSize: fitSize\(top, top\.length > 8 \? 78 : 96, STICKER\.w - 40\), whiteSpace: 'nowrap'/);
  const uz = 만들기('uz');
  assert.ok(uz('SIZNING NAVBAT', 78, 760) * 'SIZNING NAVBAT'.length * 0.6 <= 760, '우즈베크 머리 글은 이름표 폭 안 한 줄');
  assert.match(손글('name/timeline.ts'), /\('display' in CONFIG \? \(CONFIG as \{ display\?: string \}\)\.display : undefined\) \?\? CONFIG\.mongolian/);
  assert.doesNotMatch(손글('name/timeline.ts'), /CONFIG\.display \?\?/);
});

test('B2 · GB1 · GB2 — 게시 상태 막기는 --보충 · 새로 세우기에도 걸리고, 판이 배열이 아닌 기록 · 깨진 준비.json · 깨진 config.ts는 멈춘다(없는 파일만 빈 값)', async () => {
  const { 편세우기, 게시상태막기, 자기이름읽기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손상태');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261209');
  편세우기({ 편폴더: 편, 이름: 'Номин', 실행: true, ...손기본() });
  const 준비파일 = path.join(편, '게시', '준비.json');
  const 옛 = fs.readFileSync(준비파일, 'utf8');
  // 예약됨 편은 --보충도 멈춘다
  fs.writeFileSync(준비파일, JSON.stringify({ ...JSON.parse(옛), 상태: '예약됨' }));
  assert.throws(() => 편세우기({ 편폴더: 편, 보충: true, 실행: true, ...손기본() }), 손오류(/예약 · 게시된 편/));
  // 판이 배열이 아니면 손상된 기록
  fs.writeFileSync(준비파일, JSON.stringify({ ...JSON.parse(옛), 판: { 계정: 'lab-instagram', 상태: '게시됨' } }));
  assert.throws(() => 게시상태막기(편), 손오류(/판이 배열이 아니다/));
  assert.throws(() => 편세우기({ 편폴더: 편, 보충: true, ...손기본() }), 손오류(/판이 배열이 아니다/));
  // 깨진 준비.json은 --보충 · --덮어쓰기 모두 멈춘다
  fs.writeFileSync(준비파일, '{ "손글씨이름": ');
  assert.throws(() => 자기이름읽기(편), 손오류(/준비\.json/));
  assert.throws(() => 편세우기({ 편폴더: 편, 이름: 'Номин', 덮어쓰기: true, ...손기본() }), 손오류(/준비\.json/));
  fs.writeFileSync(준비파일, 옛);
  // 준비.json 없이 게시결과.json만 게시됨이어도 새로 세우기를 멈춘다
  const 편2 = path.join(마케팅, 'LAB_손글씨이름_훌란_mn_20261209');
  fs.mkdirSync(path.join(편2, '게시'), { recursive: true });
  fs.writeFileSync(path.join(편2, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-youtube', 상태: '게시됨' }] }));
  assert.throws(() => 편세우기({ 편폴더: 편2, 이름: 'Хулан', 실행: true, ...손기본() }), 손오류(/예약 · 게시된 편/));
  fs.writeFileSync(path.join(편2, '게시', '게시결과.json'), '{ 깨짐');
  assert.throws(() => 편세우기({ 편폴더: 편2, 이름: 'Хулан', ...손기본() }), 손오류(/게시결과\.json/));
  assert.equal(fs.existsSync(path.join(편2, 'remotion')), false);
  // 깨진 config.ts(mongolian 칸이 끊김)는 멈추고, 없는 파일만 빈 값
  const 편3 = path.join(마케팅, 'LAB_손글씨이름_빈_mn_20261209');
  assert.deepEqual(자기이름읽기(편3), { 이름: null, 한글: null });
  fs.mkdirSync(path.join(편3, 'remotion', 'src', 'name'), { recursive: true });
  fs.writeFileSync(path.join(편3, 'remotion', 'src', 'name', 'config.ts'), "export const CONFIG = {\n  mongolian: 'Номин,\n};\n");
  assert.throws(() => 자기이름읽기(편3), 손오류(/config\.ts/));
  assert.throws(() => 편세우기({ 편폴더: 편3, 이름: 'Номин', 덮어쓰기: true, ...손기본() }), 손오류(/config\.ts/));
});

test('B3 · GB13 — サクラ 편은 --보충 --이름 Sakura · --덮어쓰기 --이름 Sakura에서도 같은 이름으로 보고 원래 표기 サクラ를 지킨다(TOP3 포함)', async () => {
  const { 편세우기, 이름같은가, 자기이름읽기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손원래');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_사쿠라_ja_20261215');
  편세우기({ 편폴더: 편, 언어: 'ja', 이름: 'サクラ', 실행: true, ...손기본() });
  assert.equal(준비읽기(편).손글씨이름.원래이름, 'サクラ');
  assert.match(손설정읽기(편), /display: 'サクラ'/);
  assert.equal(이름같은가('Sakura', { 이름: 'Sakura', 원래이름: 'サクラ' }, 'ja'), true);
  assert.equal(이름같은가('サクラ', { 이름: 'Sakura', 원래이름: null }, 'ja'), true, '변환기 이름(サクラ → Sakura)으로도 견준다');
  assert.equal(이름같은가('Hana', { 이름: 'Sakura', 원래이름: 'サクラ' }, 'ja'), false);
  fs.rmSync(path.join(편, 'remotion', 'src', 'lib', 'fonts.ts'));
  const 옛설정 = 손설정읽기(편);
  const r = 편세우기({ 편폴더: 편, 이름: 'Sakura', 보충: true, 실행: true, ...손기본() });
  assert.deepEqual(r.쓸것, ['remotion/src/lib/fonts.ts']);
  assert.equal(손설정읽기(편), 옛설정);
  assert.throws(() => 편세우기({ 편폴더: 편, 이름: 'Hana', 보충: true, ...손기본() }), 손오류(/--보충은 이 편의 이름/));
  // 덮어쓰기 — Sakura로 다시 세워도 화면 표기는 さくら가 아니라 サクラ
  편세우기({ 편폴더: 편, 이름: 'Sakura', 덮어쓰기: true, 실행: true, ...손기본() });
  assert.match(손설정읽기(편), /display: 'サクラ'/);
  assert.equal(준비읽기(편).손글씨이름.원래이름, 'サクラ');
  // 준비.json이 없으면 config.ts display에서 원래 표기를 되살린다
  fs.rmSync(path.join(편, '게시', '준비.json'));
  assert.equal(자기이름읽기(편).원래이름, 'サクラ');
  // TOP3 — 세 이름의 원래 표기도 준비.json · config.ts에 남고 다시 세워도 지킨다
  const 탑 = path.join(마케팅, 'LAB_손글씨이름_top3_ja_20261217');
  편세우기({ 편폴더: 탑, 언어: 'ja', 변주: 'TOP3', 이름들: 'サクラ,りょう,Yuki', 실행: true, ...손기본() });
  assert.equal(준비읽기(탑).손글씨이름.이름들[0].원래이름, 'サクラ');
  편세우기({ 편폴더: 탑, 변주: 'TOP3', 이름들: 'Sakura,りょう,Yuki', 덮어쓰기: true, 실행: true, ...손기본() });
  assert.match(손설정읽기(탑), /name: 'Sakura', display: 'サクラ'/);
});

test('B4 · GB12 — pt-BR gu · qu는 e · i 앞에서만 한 자음(Gustavo 3음절), en Mia 소리 조각은 mi · a', async () => {
  const { 라틴음절, 라틴조각 } = await 들이기(손글씨틀);
  assert.deepEqual(라틴음절('Gustavo', 'pt-BR'), ['Gus', 'ta', 'vo']);
  assert.deepEqual(라틴음절('Augusto', 'pt-BR'), ['Au', 'gus', 'to']);
  assert.deepEqual(라틴음절('Guilherme', 'pt-BR'), ['Gui', 'lher', 'me'], 'gui는 한 자음 + i');
  assert.deepEqual(라틴음절('Raquel', 'pt-BR'), ['Ra', 'quel']);
  assert.deepEqual(라틴음절('Mia', 'en'), ['Mi', 'a']);
  assert.deepEqual(라틴조각('Mia', ['미', '아'], 'en'), ['mi', 'a']);
  assert.deepEqual(라틴조각('Liam', ['리', '엄'], 'en'), ['li', 'am']);
  assert.deepEqual(라틴조각('Noah', ['노', '아'], 'en'), ['no', 'ah']);
});

test('B5 · GB14 — TOP3 --다음이름 출처의 요청수도 쓰는 차례(3위 → 1위)로 적고, 개수 오류는 이름을 그대로 보인다', async () => {
  const { 세이름정하기 } = await 들이기(손글씨틀);
  const 뿌리 = 임시('손역순');
  const 장부 = 후보장부(뿌리, [
    { 이름: 'Номин', 한글: '노민', 음절: ['노', '민'], 요청수: 9, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Хулан', 한글: '훌란', 음절: ['훌', '란'], 요청수: 5, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
    { 이름: 'Амина', 한글: '아미나', 음절: ['아', '미', '나'], 요청수: 2, 첫요청일: '2026-12-08', 최근요청일: '2026-12-08', 제작됨: false },
  ]);
  const r = 세이름정하기({ 다음이름: true, 후보파일: 장부, 마케팅폴더: 뿌리 });
  assert.deepEqual(r.map((x) => x.이름), ['Амина', 'Хулан', 'Номин'], '마지막이 요청 1위');
  assert.match(r[0].출처, /요청 2 · 5 · 9건 — 마지막이 1위/);
  assert.throws(() => 세이름정하기({ 이름들: [{ 이름: 'Номин' }, { 이름: 'Хулан' }] }), (e) => /Номин,Хулан/.test(e.message) && !/object Object/.test(e.message));
});

test('GB3 — 같은 폴더 다른 손글씨이름 편이 쥔 (언어, 슬롯)은 자동 선택이 건너뛰고, 명시 --슬롯은 --덮어쓰기여도 멈춘다 · 깨진 준비.json은 멈춘다', async () => {
  const { 편세우기, 손글씨점유 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손슬롯');
  const 세움 = (이름, o = {}) => 편세우기({ 편폴더: path.join(마케팅, 이름), 실행: true, ...손기본(), ...o });
  assert.equal(세움('LAB_손글씨이름_a_mn_20261209', { 이름: 'Номин' }).슬롯, '2026-12-10');
  assert.equal(세움('LAB_손글씨이름_b_mn_20261209', { 이름: 'Хулан' }).슬롯, '2026-12-16', '12-10은 a가 쥐었고 12-11~15는 손글씨이름 칸이 없다(수요일 주 1회)');
  assert.throws(() => 세움('LAB_손글씨이름_c_mn_20261209', { 이름: 'Амина', 슬롯: '2026-12-10' }), 손오류(/같은 슬롯/));
  assert.throws(() => 세움('LAB_손글씨이름_b_mn_20261209', { 이름: 'Хулан', 슬롯: '2026-12-10', 덮어쓰기: true }), 손오류(/같은 슬롯/));
  // 자기 편은 빼고 본다 — 제 슬롯으로 다시 세우기는 된다
  assert.equal(세움('LAB_손글씨이름_a_mn_20261209', { 이름: 'Номин', 덮어쓰기: true }).슬롯, '2026-12-10');
  // 다른 언어는 같은 날이어도 따로
  assert.equal(손글씨점유([마케팅]).get('mn|2026-12-10').length, 1);
  // --마케팅폴더가 다르면 그 폴더와 편 부모 폴더를 모두 본다
  const 다른 = 임시('손슬롯다른');
  assert.throws(() => 편세우기({ 편폴더: path.join(다른, 'LAB_손글씨이름_d_mn_20261209'), 이름: 'Амина', 슬롯: '2026-12-16', 마케팅폴더: 마케팅, ...손기본() }), 손오류(/같은 슬롯/));
  const 깨진 = path.join(마케팅, 'LAB_손글씨이름_x_mn_20261209');
  fs.mkdirSync(path.join(깨진, '게시'), { recursive: true });
  fs.writeFileSync(path.join(깨진, '게시', '준비.json'), '{ "슬롯": ');
  assert.throws(() => 세움('LAB_손글씨이름_e_mn_20261209', { 이름: 'Амина' }), 손오류(/깨진 준비\.json/));
  fs.writeFileSync(path.join(깨진, '게시', '준비.json'), JSON.stringify({ 슬롯: '2026-02-30' }));
  assert.throws(() => 세움('LAB_손글씨이름_e_mn_20261209', { 이름: 'Амина' }), 손오류(/슬롯/));
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_손글씨이름_e_mn_20261209')), false);
});

test('GB4 · GB9 — 편틀 원천 · 다른 전용 형식 폴더는 멈추고, 폴더 언어 조각과 --언어가 다르면 경고가 아니라 멈춘다', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손위험');
  const 멈춤 = (이름, re, o = {}) => assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 이름), 이름: 'Номин', ...손기본(), ...o }), 손오류(re), 이름);
  멈춤('LAB_손글씨이름틀', /틀 원천/);
  멈춤('LAB_참여그래픽틀', /틀 원천/);
  멈춤('틀', /틀 원천/);
  for (const 이름 of ['LAB_참여그래픽_mn_20261209', 'LAB_댓글참여_mn_20261209', 'LAB_오팔린_a_mn_20261209', 'LAB_리벳_a_mn_20261209', 'LAB_PULSE_a_mn_20261209', 'LAB_노래_a_mn_20261209', 'LAB_퀴즈_a_mn_20261209']) 멈춤(이름, /다른 전용 형식/);
  // 저장소 안 틀 원천 · tools/편틀 안도 멈춘다(미리 보기여도)
  assert.throws(() => 편세우기({ 편폴더: path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀'), 이름: 'Номин', 기준건너뜀: true }), 손오류(/틀 원천/));
  assert.throws(() => 편세우기({ 편폴더: path.join(REPO, 'tools', '편틀', 'LAB_손글씨이름_a_mn_20261209'), 이름: 'Номин', 기준건너뜀: true }), 손오류(/틀 원천/));
  // 폴더 언어 충돌
  멈춤('LAB_손글씨이름_린_vi_20261215', /언어 조각\(_vi_\)/);
  멈춤('LAB_손글씨이름_노민_mn_20261215', /언어 조각\(_mn_\)/, { 언어: 'vi', 이름: 'Linh' });
  assert.deepEqual(fs.readdirSync(마케팅), [], '아무것도 쓰지 않는다');
});

test('GB5 — --실행은 잠금을 쥔 뒤 이 편의 변주 · 이름 · 슬롯을 다시 읽는다(잠금을 기다리는 사이 바뀐 준비.json을 따른다) · 슬롯 폴더 잠금', async () => {
  const { 편세우기, 잠금경로 } = await 들이기(손글씨틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 마케팅 = 임시('손경합');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261209');
  편세우기({ 편폴더: 편, 이름: 'Номин', 슬롯: '2026-12-16', 실행: true, ...손기본() });
  const 준비파일 = path.join(편, '게시', '준비.json');
  const 새준비 = JSON.stringify({ ...준비읽기(편), 손글씨변주: '뜻풀이', 슬롯: '2026-12-23', 손글씨이름: { ...준비읽기(편).손글씨이름, 뜻: 'эрдэнэ' } });
  const 준비됨 = path.join(마케팅, '자식준비됨');
  // 자식이 편 폴더 잠금을 쥔 채 준비.json을 뜻풀이 · 12-23으로 바꾸고 놓는다 — 부모는 잠금 앞에서는 단독으로 가늠하지만 잠금 안에서 다시 읽는다
  const 자식글 = `const fs = require('fs'); const { OS잠금 } = require(${JSON.stringify(path.join(REPO, 'tools', 'lib', 'OS잠금.js'))});
const [잠금파일, 준비파일, 새글, 표시] = process.argv.slice(1);
const l = OS잠금(잠금파일, { 기다림ms: 0 }); if (l.busy) process.exit(3);
fs.writeFileSync(표시, '1'); const 끝 = Date.now() + 500; while (Date.now() < 끝) {}
fs.writeFileSync(준비파일, 새글); l.풀기();`;
  const { spawn } = require('node:child_process');
  const 자식 = spawn(process.execPath, ['-e', 자식글, 잠금경로(편, { 잠금폴더: 시험잠금 }), 준비파일, 새준비, 준비됨], { stdio: 'ignore' });
  const 끝남 = new Promise((res) => 자식.on('exit', res));
  for (let i = 0; i < 250 && !fs.existsSync(준비됨); i++) 잠깐(20);
  assert.ok(fs.existsSync(준비됨), '자식이 잠금을 쥐었다');
  const r = 편세우기({ 편폴더: 편, 보충: true, 실행: true, 잠금기다림ms: 10000, ...손기본() });
  assert.equal(await 끝남, 0);
  assert.equal(r.변주, '뜻풀이', '잠금 안에서 다시 읽은 변주');
  assert.equal(r.슬롯, '2026-12-23', '잠금 안에서 다시 읽은 슬롯');
  // 슬롯 폴더(마케팅 폴더 · 편 부모)도 잠근다 — 잠겨 있으면 멈추고 아무것도 쓰지 않는다
  const 잠금 = OS잠금(잠금경로(path.join(마케팅, '.손글씨슬롯'), { 잠금폴더: 시험잠금 }), { 기다림ms: 0 });
  try {
    assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_손글씨이름_훌란_mn_20261209'), 이름: 'Хулан', 실행: true, 잠금기다림ms: 50, ...손기본() }), 손오류(/슬롯/));
  } finally { 잠금.풀기(); }
  assert.equal(fs.existsSync(path.join(마케팅, 'LAB_손글씨이름_훌란_mn_20261209')), false);
});

test('GB6 — --보충은 준비.json과 다른 --슬롯 · --뜻 · --한글 · --언어 · --변주를 주면 멈춘다(같은 값은 지난다)', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손보충불일치');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_노민_mn_20261209');
  편세우기({ 편폴더: 편, 이름: 'Номин', 변주: '뜻풀이', 뜻: 'эрдэнэ', 슬롯: '2026-12-16', 실행: true, ...손기본() });
  const 보충 = (o) => 편세우기({ 편폴더: 편, 보충: true, 실행: true, ...손기본(), ...o });
  assert.throws(() => 보충({ 슬롯: '2026-12-23' }), 손오류(/준비\.json과 다른 옵션.*--슬롯/));
  assert.throws(() => 보충({ 뜻: 'өөр' }), 손오류(/--뜻/));
  assert.throws(() => 보충({ 한글: '노밍' }), 손오류(/--한글/));
  assert.throws(() => 보충({ 변주: '단독' }), 손오류(/--변주/));
  assert.throws(() => 보충({ 언어: 'vi' }), 손오류(/언어/));
  assert.equal(보충({ 슬롯: '2026-12-16', 뜻: 'эрдэнэ', 한글: '노민', 언어: 'mn', 변주: '뜻풀이' }).쓸것.length, 0, '같은 값은 지난다');
});

test('GB7 — 설정읽기는 여러 줄로 줄바꿈한 TOP3 items도 세 항목(name · display · hangul · syllables)을 모두 되살리고 맨 위 칸과 섞지 않는다', async () => {
  const { 설정읽기 } = await 들이기(손글씨틀);
  const 글 = `export const CONFIG: NameConfig = {
  mongolian: 'Хулан',
  slotDate: '2026-12-19',
  variant: 'TOP3',
  items: [
    {
      name: 'Хулан',
      hangul: '훌라안',
      syllables: [
        '훌',
        '라',
        '안',
      ],
      origSyllables: ['Ху', 'лан'],
      vo: { syl: [0.48, 0.48, 0.48], full: 1.4 },
    },
    { name: 'Номин', display: 'Номин{}', hangul: '노민', syllables: ['노', '민'], hot: [false, false] },
    {
      name: "Амина",
      // 주석 } ] 도 블록을 끊지 않는다
      hangul: '아미나',
      syllables: ['아', '미', '나'],
    },
  ],
  hangul: '훌란',
  lang: 'mn',
};
`;
  const r = 설정읽기(글);
  assert.equal(r.이름, 'Хулан');
  assert.equal(r.한글, '훌란', '맨 위 hangul(items 안 값이 아니라)');
  assert.equal(r.변주, 'TOP3');
  assert.deepEqual(r.항목들.map((x) => x.이름), ['Хулан', 'Номин', 'Амина']);
  assert.deepEqual(r.항목들[0].음절, ['훌', '라', '안']);
  assert.equal(r.항목들[1].원래이름, 'Номин{}');
  assert.deepEqual(r.항목들[2].음절, ['아', '미', '나']);
});

test('GB8 — TOP3 순번 음성(vo/pick/t1~t3_*)이 있으면 세 이름 순서가 이 편 기록과 같을 때만 다시 세운다', async () => {
  const { 편세우기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손순번음성');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_top3_mn_20261209');
  const 기본 = { 편폴더: 편, 변주: 'TOP3', 실행: true, ...손기본() };
  편세우기({ ...기본, 이름들: 'Номин,Хулан,Амина' });
  fs.writeFileSync(path.join(편, 'remotion', 'public', 'vo', 'pick', 't1_s1.wav'), 'RIFF');
  assert.throws(() => 편세우기({ ...기본, 이름들: 'Хулан,Номин,Амина', 덮어쓰기: true }), 손오류(/순번 음성/));
  assert.match(준비읽기(편).손글씨이름.이름들.map((x) => x.이름).join(','), /^Номин,Хулан,Амина$/, '그대로');
  편세우기({ ...기본, 이름들: 'Номин,Хулан,Амина', 덮어쓰기: true });
  // 음성을 치우면 순서를 바꿀 수 있다
  fs.rmSync(path.join(편, 'remotion', 'public', 'vo', 'pick', 't1_s1.wav'));
  편세우기({ ...기본, 이름들: 'Хулан,Номин,Амина', 덮어쓰기: true });
  assert.deepEqual(준비읽기(편).손글씨이름.이름들.map((x) => x.이름), ['Хулан', 'Номин', 'Амина']);
});

test('여는 장면 — 몽골 새 편은 앞뒤 편과 겹치지 않게 고르고, 준 값 · 이 편에 적힌 값을 지키며, 다른 언어와 TOP3 · 「없음」은 예전 화면이다', async () => {
  const { 편세우기, 편틀오류, 여는장면들, 여는장면고르기, 여는장면없는필름인가, 설정읽기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손여는');
  const 편 = (이름) => path.join(마케팅, 이름);
  const 세움 = (이름, o) => 편세우기({ 편폴더: 편(이름), 마케팅폴더: 마케팅, 실행: true, ...손기본(), ...o });
  assert.deepEqual([...여는장면들], ['쓰기먼저', '완성먼저', '조립']);
  // 이어지는 세 편은 셋을 모두 돌고, 넷째는 가장 오래된 것으로 돌아온다
  const 차례 = [['가', 'Энхжин', '2026-12-27'], ['나', 'Хулан', '2026-12-30'], ['다', 'Номин', '2027-01-03'], ['라', 'Амина', '2027-01-06']]
    .map(([꼬리, 이름, 슬롯]) => 세움(`LAB_손글씨이름_${꼬리}_mn_20261222`, { 이름, 슬롯 }));
  assert.deepEqual(차례.map((r) => r.여는장면), ['쓰기먼저', '완성먼저', '조립', '쓰기먼저']);
  assert.ok(차례.every((r) => r.남은일.some((x) => x.includes(`여는 장면 「${r.여는장면}」`))));
  for (const r of 차례) {
    const 준비 = 준비읽기(r.편폴더);
    assert.equal(준비.여는장면, r.여는장면);
    assert.ok(!('여는장면' in 준비.손글씨이름));
    assert.match(손설정읽기(r.편폴더), new RegExp(`^  opening: '${r.여는장면}',$`, 'm'));
    assert.equal(설정읽기(손설정읽기(r.편폴더)).여는장면, r.여는장면);
    assert.ok(판시각들(준비).every((t) => t === `${r.슬롯}T13:00:00+09:00`));
    assert.match(fs.readFileSync(path.join(r.편폴더, '기획.md'), 'utf8'), /화면 가득 당긴 이름표/);
    assert.ok(fs.existsSync(path.join(r.편폴더, 'remotion', 'src', 'name', 'Opening.tsx')));
  }
  // 사이에 끼우는 편은 앞뒤 모두와 다르다 · 버린 편은 세지 않는다
  assert.equal(여는장면고르기([{ 슬롯: '2026-12-27', 여는장면: '쓰기먼저' }, { 슬롯: '2027-01-03', 여는장면: '조립' }], '2026-12-30'), '완성먼저');
  const 라준비 = path.join(편('LAB_손글씨이름_라_mn_20261222'), '게시', '준비.json');
  fs.writeFileSync(라준비, JSON.stringify({ ...JSON.parse(fs.readFileSync(라준비, 'utf8')), 상태: '버림' }, null, 2));
  assert.equal(세움('LAB_손글씨이름_마_mn_20261222', { 이름: 'Тэмүүлэн', 슬롯: '2027-01-06' }).여는장면, '쓰기먼저');
  // 준 값이 먼저고, 다시 세우거나 보충해도 이 편에 적힌 값을 지킨다
  const 바 = 세움('LAB_손글씨이름_바_mn_20261222', { 이름: 'Батзориг', 슬롯: '2027-01-10', 여는장면: '조립' });
  assert.equal(바.여는장면, '조립');
  assert.equal(세움('LAB_손글씨이름_바_mn_20261222', { 이름: 'Батзориг', 덮어쓰기: true }).여는장면, '조립');
  assert.equal(세움('LAB_손글씨이름_바_mn_20261222', { 보충: true }).쓸것.length, 0);
  assert.throws(() => 세움('LAB_손글씨이름_바_mn_20261222', { 보충: true, 여는장면: '쓰기먼저' }), (e) => e instanceof 편틀오류 && /--여는장면/.test(e.message));
  assert.equal(세움('LAB_손글씨이름_바_mn_20261222', { 이름: 'Батзориг', 덮어쓰기: true, 여는장면: '없음' }).여는장면, null);
  assert.ok(!('여는장면' in 준비읽기(편('LAB_손글씨이름_바_mn_20261222'))));
  assert.doesNotMatch(손설정읽기(편('LAB_손글씨이름_바_mn_20261222')), /^  opening: /m);
  // 다른 언어는 주지 않으면 예전 화면, 모르는 값과 TOP3는 멈춘다
  assert.equal(세움('LAB_손글씨이름_안_vi_20261222', { 언어: 'vi', 이름: 'Anh' }).여는장면, null);
  assert.throws(() => 세움('LAB_손글씨이름_사_mn_20261222', { 이름: 'Номин', 여는장면: '번쩍' }), (e) => e instanceof 편틀오류 && /모르는 여는 장면/.test(e.message));
  assert.throws(() => 세움('LAB_손글씨이름_사_mn_20261222', { 변주: 'TOP3', 이름들: 'Номин,Хулан,Амина', 여는장면: '조립' }), (e) => e instanceof 편틀오류 && /TOP3/.test(e.message));
  // 여는 장면을 모르는 앞선 판 편을 보충하면 Opening.tsx를 채우지 않는다
  const 필름 = path.join(편('LAB_손글씨이름_가_mn_20261222'), 'remotion', 'src', 'name', 'Film.tsx');
  assert.equal(여는장면없는필름인가(필름), false);
  fs.writeFileSync(필름, fs.readFileSync(필름, 'utf8').replace(/^import \{ Opening, OpeningSound \} from '\.\/Opening';\r?\n/m, ''));
  assert.equal(여는장면없는필름인가(필름), true);
  fs.rmSync(path.join(path.dirname(필름), 'Opening.tsx'));
  assert.deepEqual(세움('LAB_손글씨이름_가_mn_20261222', { 보충: true }).쓸것, []);
});

test('두 번 적는 소리 — 모음 사이 л을 ㄹ 두 번으로 적는 몽골 단독 편에만 비교 장면을 넣고, 조각도 л을 두 자리에 보인다', async () => {
  const { 편세우기, 두번소리찾기, 키릴조각 } = await 들이기(손글씨틀);
  assert.deepEqual(두번소리찾기('Хулан', ['훌', '란']), { mark: 'л', jamo: 'ㄹ', right: ['훌란', 'Хулан'], wrong: ['후란', 'Хуран'], at: 2.78 });
  assert.deepEqual(두번소리찾기('Тэмүүлэн', ['테', '물', '렌']).wrong, ['테무렌', 'Тэмүүрэн']);
  // л이 없거나 받침으로만 쓰이면 이야기가 되지 않는다
  assert.equal(두번소리찾기('Номин', ['노', '민']), null);
  assert.equal(두번소리찾기('Билгүүн', ['빌', '궁']), null);
  assert.deepEqual(키릴조각('Хулан', ['훌', '란']), ['хул', 'лан']);
  assert.deepEqual(키릴조각('Билгүүн', ['빌', '궁']), ['бил', 'гүүн']);
  const 마케팅 = 임시('손두번');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_두번_mn_20261222');
  const 세움 = (o) => 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, ...손기본(), ...o });
  세움({ 이름: 'Хулан', 슬롯: '2026-12-30', 두번소리: true });
  assert.match(손설정읽기(편), /^  double: \{ mark: 'л', jamo: 'ㄹ', right: \['훌란', 'Хулан'\], wrong: \['후란', 'Хуран'\], at: 2\.78 \},$/m);
  assert.match(손설정읽기(편), /^  rule: \['Энэ нэрийн «Л» үсгийг', 'хоёр удаа бичнэ!'\],$/m);
  assert.match(fs.readFileSync(path.join(편, '검문', '대본_mn.txt'), 'utf8'), /^\[규칙\] Энэ нэрийн эл үсгийг хоёр удаа бичнэ! Ганц бичвэл Хуран болчихно\.$/m);
  assert.match(fs.readFileSync(path.join(편, '기획.md'), 'utf8'), /Л × 1 후란 → Хуран ✗/);
  // 대본 초안의 끝 문장은 그날 끝 화면 문구를 그대로 읽는다(2026-12-22 — 화면과 목소리가 다른 물음이었다)
  assert.match(fs.readFileSync(path.join(편, '검문', '대본_mn.txt'), 'utf8'), /^\[끝\] Дараагийн дугаарт таны нэр орох уу\? Сэтгэгдэлд нэрээ бичээрэй!$/m);
  // 다시 세워도 이 편에 적힌 이야기를 지키고, 주지 않은 편에는 넣지 않는다
  세움({ 이름: 'Хулан', 덮어쓰기: true });
  assert.match(손설정읽기(편), /^  double: \{/m);
  const 보통 = path.join(마케팅, 'LAB_손글씨이름_보통_mn_20261222');
  편세우기({ 편폴더: 보통, 마케팅폴더: 마케팅, 실행: true, ...손기본(), 이름: 'Тэмүүлэн', 슬롯: '2027-01-06' });
  assert.doesNotMatch(손설정읽기(보통), /^  double: /m);
  assert.throws(() => 편세우기({ 편폴더: 보통, 마케팅폴더: 마케팅, 실행: true, ...손기본(), 이름: 'Номин', 슬롯: '2027-01-06', 덮어쓰기: true, 두번소리: true }), 손오류(/두번소리를 쓸 수 없는 이름/));
  assert.throws(() => 편세우기({ 편폴더: 보통, 마케팅폴더: 마케팅, 실행: true, ...손기본(), 이름: 'Хулан', 변주: '뜻풀이', 슬롯: '2027-01-06', 덮어쓰기: true, 두번소리: true }), 손오류(/몽골 단독/));
});

test('여는 장면 화면 — Opening.tsx는 모듈 맨 위에서 Film.tsx 값을 쓰지 않고, opening 칸이 없거나 TOP3면 예전 시간표 그대로다', () => {
  const 원천 = path.join(REPO, 'docs', '마케팅', 'LAB_손글씨이름틀', '틀', 'remotion', 'src');
  const 읽기 = (안) => fs.readFileSync(path.join(원천, ...안.split('/')), 'utf8').replace(/\r\n/g, '\n');
  const 여는 = 읽기('name/Opening.tsx');
  const 들인 = /import \{([^}]*)\} from '\.\/Film';/.exec(여는)[1].split(',').map((x) => x.trim()).filter(Boolean);
  // 맨 위(들여쓰기 없는) 값 선언 줄에는 Film.tsx에서 들인 이름이 없다 — 컴포넌트(React.FC)와 함수 몸통에서만 쓴다
  for (const 줄 of 여는.split('\n').filter((x) => /^const [^=]+= (?!\()/.test(x) && !/React\.FC/.test(x))) for (const 이름 of 들인) assert.doesNotMatch(줄, new RegExp(`\\b${이름}\\b(?!:)`), 줄);
  const 시간표 = 읽기('name/timeline.ts');
  assert.match(시간표, /variant === 'TOP3' \? null : openingOf/);
  assert.match(시간표, /: OPENING \? \(OPENING === '조립' && DOUBLE \? 2\.7 : 2\.05\) : 0;/);
  assert.match(시간표, /: schedule\(n\.strokes, Math\.max\(2\.35, open \+ 0\.3\), 0\.24\);/, '여는 장면이 없으면(open 0) 첫 획은 예전 2.35초');
  assert.match(시간표, /const sylBase = OPENING === '쓰기먼저' \|\| OPENING === '완성먼저' \? hookEnd : 2\.95;/);
  assert.match(시간표, /const end = rule \+ VO\.rule \+ \(DOUBLE \? 0\.7 : 0\.25\);/, '두 번 적는 소리가 없으면 끝 화면 때는 예전 그대로');
  assert.match(읽기('name/Film.tsx'), /const opening = OPENING !== null && f < fr\(T\.open\);/);
  assert.match(읽기('film/hangul.ts'), /wobble = 0\.012\)/, '이름표 글씨 떨림은 예전 값');
});

test('GB10 — mn도 원장의 몽골 4계정 · 그날 「손글씨이름」 칸을 확인하고(빈 · 손상 원장은 멈춤), 칸 시각은 원장의 그날 시각이다(12-10은 09:00)', async () => {
  const { 편세우기, 계정표읽기 } = await 들이기(손글씨틀);
  const 마케팅 = 임시('손원장');
  const 편 = (이름) => path.join(마케팅, 이름);
  assert.throws(() => 편세우기({ 편폴더: 편('LAB_손글씨이름_a_mn_20261209'), 이름: 'Номин', 계정표: {}, ...손기본() }), 손오류(/계정이 없다: lab-instagram/));
  const 원장 = JSON.parse(JSON.stringify(계정표읽기()));
  delete 원장['lab-tiktok'];
  assert.throws(() => 편세우기({ 편폴더: 편('LAB_손글씨이름_a_mn_20261209'), 이름: 'Номин', 계정표: 원장, ...손기본() }), 손오류(/lab-tiktok/));
  const 닫힌 = JSON.parse(JSON.stringify(계정표읽기()));
  닫힌['lab-youtube'].dailyFormatsFrom = { ...닫힌['lab-youtube'].dailyFormatsFrom, 손글씨이름: '2099-01-01' }; // 유튜브만 그 칸이 아직 안 열린 원장
  assert.throws(() => 편세우기({ 편폴더: 편('LAB_손글씨이름_a_mn_20261209'), 이름: 'Номин', 슬롯: '2026-12-20', 계정표: 닫힌, ...손기본() }), 손오류(/열려 있지 않다/));
  const 깨진원장 = path.join(마케팅, '깨진원장.json');
  fs.writeFileSync(깨진원장, '{ "accounts": ');
  assert.throws(() => 계정표읽기(깨진원장), 손오류(/계정 원장/));
  const r = 편세우기({ 편폴더: 편('LAB_손글씨이름_a_mn_20261209'), 이름: 'Номин', 실행: true, ...손기본() });
  assert.deepEqual(준비읽기(편('LAB_손글씨이름_a_mn_20261209')).판.map((p) => p.계정), ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
  assert.deepEqual(판시각들(준비읽기(편('LAB_손글씨이름_a_mn_20261209'))), Array(4).fill(`${r.슬롯}T09:00:00+09:00`));
  assert.equal(r.칸시각, '09:00(KST)');
});

// ── 참여그래픽틀 ──
test('B1 · GB11 — 참여그래픽 Film.tsx 전각 폭(가나 · 전각 문장부호 1.0, 반각 - 0.56)과 timeline.ts 한글 어절 전체 획순(3어절 자르기 없음 · 음절 상한만)', () => {
  const 필름 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'Film.tsx'), 'utf8');
  const m = /^const WIDE = (\/.*\/);$/m.exec(필름);
  assert.ok(m);
  assert.equal(m[1], '/[' + ['1100-\\u11FF', '3000-\\u30FF', '3400-\\u9FFF', 'AC00-\\uD7AF', 'F900-\\uFAFF', 'FF00-\\uFFEF'].map((x) => `\\u${x}`).join('') + ']/');
  const WIDE = new Function(`return ${m[1]};`)();
  for (const c of ['あ', 'ア', 'ー', '、', '「', '漢', '한', 'ᄀ', '！']) assert.ok(WIDE.test(c), c);
  for (const c of ['-', 'a', 'Ж', '1', ' ']) assert.equal(WIDE.test(c), false, c);
  const 시간표 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'timeline.ts'), 'utf8');
  const 낱말줄 = /const words = .*$/m.exec(시간표)[0];
  assert.doesNotMatch(낱말줄, /slice\(0, 3\)/, '어절을 자르지 않는다');
  assert.match(시간표, /export const MAX_SYL = 24;/);
  assert.match(시간표, /if \(chars > MAX_SYL\) throw new Error/);
  assert.match(시간표, /Math\.floor\(MAX_H \/ \(words\.length \* 1\.22\)\)/, '넷 이상 어절은 칸을 줄여 높이 안에');
});

test('C1 · GC1 · GC2 · C2 · GC9 — 괄호 · 따옴표 · 콜론 · 전각 핸들, SNS · 단축 링크 · 맨 도메인, 괄호 · 8자리 · 국제 번호, 문장부호뿐인 --한글, 겹친 --보기는 멈춘다', async () => {
  const { 내용정하기, 개인정보꼴 } = await 들이기(참여틀);
  const 걸림꼴 = (글) => (개인정보꼴.find(([, re]) => re.test(글)) || [null])[0];
  for (const 글 of ['(@user_01)', '「@sakura_jp」', 'ID:@user_01', '日本語の@user です', '＠user', 'こんにちは@さくら']) assert.equal(걸림꼴(글), '@핸들', 글);
  for (const 글 of ['t.me/abcd', 'wa.me/123', 'bit.ly/x1', 'youtu.be/xyz', 'instagram.com/someone', 'tiktok.com/@x', 'example.com', 'shop.vn/item', 'my-site.io', 'http://x.io']) assert.equal(걸림꼴(글), '링크', 글);
  for (const 글 of ['(202) 555-0100', '12345678', '+82 10 1234 5678', '99 11 22 33', '1234567']) assert.equal(걸림꼴(글), '전화번호 · 긴 숫자열', 글);
  assert.equal(걸림꼴('mail me a@b.mn'), '이메일');
  for (const 글 of ['I am 20 years old @ home', 'synk.im/name', '2026년 12월', 'Tôi 25 tuổi', '123456', 'a@ b']) assert.equal(걸림꼴(글), null, 글);
  assert.throws(() => 내용정하기('댓글사연풀이', { 한글: '괜찮아요', 원문: 'DM me (@user_01)', 풀이: 'ok' }), /@핸들/);
  assert.throws(() => 내용정하기('댓글사연풀이', { 한글: '괜찮아요', 원문: 'call (202) 555-0100', 풀이: 'ok' }), /전화번호/);
  // C2 — 완성형 한글이 하나도 없으면 멈춘다
  assert.throws(() => 내용정하기('댓글한줄한글', { 한글: '???' }), /완성형 한글이 1자 이상/);
  assert.throws(() => 내용정하기('댓글한줄한글', { 한글: '?!' }), /완성형 한글이 1자 이상/);
  assert.equal(내용정하기('댓글한줄한글', { 한글: '정말?!' }).한글, '정말?!');
  // GC9 — 겹친 보기
  assert.throws(() => 내용정하기('3초발음퀴즈', { 보기: '달|달|탈' }), /서로 달라야/);
  assert.throws(() => 내용정하기('참여한글퀴즈', { 한글: '사랑', 보기: 'Love| love |hate', 정답: '1' }), /서로 달라야/);
  assert.deepEqual(내용정하기('3초발음퀴즈', { 보기: '달|딸|탈' }).보기, ['달', '딸', '탈']);
});

test('GC8 — 3초발음퀴즈 기본 정답은 슬롯 날짜 글자 해시 — 21일 간격 같은 요일(2027-01-03 · 01-24 · 02-14)에도 셋이 갈린다', async () => {
  const { 기본정답, 내용정하기 } = await 들이기(참여틀);
  const 셋 = ['2027-01-03', '2027-01-24', '2027-02-14'].map(기본정답);
  assert.equal(new Set(셋).size, 3, 셋.join(','));
  for (const d of ['2026-12-16', '2027-01-03']) {
    assert.ok([1, 2, 3].includes(기본정답(d)));
    assert.equal(내용정하기('3초발음퀴즈', {}, d).정답, 기본정답(d), '내용정하기 기본 정답');
  }
  assert.equal(내용정하기('3초발음퀴즈', { 정답: '3' }, '2027-01-03').정답, 3, '--정답이 이긴다');
});

test('C3 · GC4 — 다른 편 준비.json: BOM은 지나고, 깨진 슬롯 · 지원 밖 언어는 조용히 넘기지 않고 멈춘다', async () => {
  const { 참여편목록, 편틀오류 } = await 들이기(참여틀);
  const 마케팅 = 임시('참손상');
  const 놓기 = (이름, 글) => { fs.mkdirSync(path.join(마케팅, 이름, '게시'), { recursive: true }); fs.writeFileSync(path.join(마케팅, 이름, '게시', '준비.json'), 글); };
  놓기('LAB_참여그래픽_mn_20261215', `\uFEFF${JSON.stringify({ 형식: '참여그래픽', 슬롯: '2026-12-16', 참여포맷: '생일한국이름', 언어: 'mn' })}`);
  assert.deepEqual(참여편목록(마케팅).map((x) => [x.이름, x.날짜, x.언어]), [['LAB_참여그래픽_mn_20261215', '2026-12-16', 'mn']]);
  놓기('LAB_참여그래픽_mn_20261217', JSON.stringify({ 형식: '참여그래픽', 슬롯: '2026-02-30' }));
  assert.throws(() => 참여편목록(마케팅), (e) => e instanceof 편틀오류 && /슬롯/.test(e.message) && /20261217/.test(e.message));
  놓기('LAB_참여그래픽_mn_20261217', JSON.stringify({ 형식: '참여그래픽', 슬롯: '2026-12-18', 언어: 'ko' }));
  assert.throws(() => 참여편목록(마케팅), (e) => e instanceof 편틀오류 && /언어/.test(e.message));
  놓기('LAB_참여그래픽_mn_20261217', JSON.stringify({ 형식: '참여그래픽', 슬롯: '2026-12-18', 언어: 'mn' }));
  assert.equal(참여편목록(마케팅).length, 2);
});

test('GC3 · GC5 · GC6 · GC7 — 마케팅 폴더와 편 부모를 모두 보고 잠그며, 폴더 언어 충돌은 멈추고, 빈 칸 안내는 옵션으로 다시 세우기, 시작일은 대상 계정 현지 날짜', async () => {
  const { 편세우기, 편틀오류, 현지오늘 } = await 들이기(참여틀);
  const { 잠금경로 } = await 들이기(손글씨틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 마케팅 = 임시('참두폴더A');
  const 부모 = 임시('참두폴더B');
  편세우기({ 편폴더: path.join(부모, 'LAB_참여그래픽_mn_20261215'), ...참기본(부모), 슬롯: '2026-12-19', 실행: true });
  // GC3 — --마케팅폴더가 달라도 편 부모(B)의 같은 슬롯 편을 본다
  assert.throws(() => 편세우기({ 편폴더: path.join(부모, 'LAB_참여그래픽_x_mn_20261215'), ...참기본(마케팅), 슬롯: '2026-12-19' }), (e) => e instanceof 편틀오류 && /같은 슬롯/.test(e.message));
  const 잠금 = OS잠금(잠금경로(path.join(부모, '.참여순번'), { 잠금폴더: 시험잠금 }), { 기다림ms: 0 });
  try {
    assert.throws(() => 편세우기({ 편폴더: path.join(부모, 'LAB_참여그래픽_y_mn_20261217'), ...참기본(마케팅), 실행: true, 잠금기다림ms: 50 }), (e) => e instanceof 편틀오류 && /참여 순번/.test(e.message));
  } finally { 잠금.풀기(); }
  assert.equal(fs.existsSync(path.join(부모, 'LAB_참여그래픽_y_mn_20261217')), false);
  // GC5 — 폴더 언어 _ja_인데 --언어 생략(mn)
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_참여그래픽_ja_20261215'), ...참기본(마케팅) }), (e) => e instanceof 편틀오류 && /언어 조각\(_ja_\)/.test(e.message));
  // GC6 — 빈 칸 안내는 옵션으로 다시 세우는 길 하나
  const r = 편세우기({ 편폴더: path.join(마케팅, 'LAB_참여그래픽_mn_20261219'), ...참기본(마케팅), 포맷: '댓글한줄한글' });
  const 안내 = r.남은일.find((x) => x.startsWith('렌더 전에 채울 내용'));
  assert.match(안내, /--한글\/--원문\/--풀이\/--보기 옵션을 넣어 --덮어쓰기 --실행으로 다시 세워 개인정보 검사와 대본\(검문\/대본_mn\.txt\)을 함께 갱신한다/);
  assert.doesNotMatch(안내, /config\.ts/);
  // GC7 — 뉴욕 12-19 22:00(한국 12-20 12:00) — 현지 오늘 다음 날 12-20(일) 칸을 고른다(한국 날짜면 12-27)
  const 때 = '2026-12-20T03:00:00Z';
  assert.equal(현지오늘('en', { 기준시각: 때 }), '2026-12-19');
  assert.equal(현지오늘('vi', { 기준시각: 때 }), '2026-12-20');
  const en = 편세우기({ 편폴더: path.join(마케팅, 'LAB_참여그래픽_생일한국이름_en'), ...참기본(마케팅), 언어: 'en', 기준시각: 때 });
  assert.equal(en.슬롯, '2026-12-20');
  assert.equal(en.준비.판[0].시각, '2026-12-20T21:00:00-05:00');
});

test('GD11 — copy.ts 확정 문구표는 바뀌지 않았고(지문) 6개국 × 5포맷 hook · sub · cta가 모두 비어 있지 않고 원문 줄과 같다', async () => {
  const { 원천표읽기, 포맷들 } = await 들이기(참여틀);
  const 파일 = path.join(참여원천, 'src', 'play', 'copy.ts');
  const 글 = fs.readFileSync(파일, 'utf8');
  assert.equal(require('node:crypto').createHash('sha256').update(글.replace(/\r\n/g, '\n')).digest('hex'), '380641541a341e8646ce666bb02a996b8e9dca64669c8b06ea40e8a04ddf696f', 'copy.ts는 한 글자도 바꾸지 않는다(윈도 체크아웃의 CRLF 줄끝만 무시, 지문은 aaea8f8dab(секундийн 오타 수정) 기준)');
  const 표 = 원천표읽기().문구;
  assert.deepEqual(Object.keys(표), [...포맷들]);
  for (const 포맷 of 포맷들) {
    assert.deepEqual(Object.keys(표[포맷]).sort(), ['en', 'ja', 'mn', 'pt-BR', 'uz', 'vi'], 포맷);
    for (const [언어, c] of Object.entries(표[포맷])) {
      for (const k of ['hook', 'sub', 'cta']) assert.ok(typeof c[k] === 'string' && c[k].trim().length > 0, `${포맷} ${언어} ${k}`);
      const 키 = 언어 === 'pt-BR' ? "'pt-BR'" : 언어;
      assert.ok(글.includes(`${키}: { hook: '${c.hook}', sub: '${c.sub}', cta: '${c.cta}' },`), `${포맷} ${언어} 원문 줄`);
      assert.match(c.cta, /↓$/, `${포맷} ${언어} cta 끝 화살표`);
    }
  }
  assert.equal(표.생일한국이름.mn.hook, 'Төрсөн сараараа солонгос нэрээ олоорой');
  assert.equal(표.생일한국이름.en.sub, 'Birth Month + Day = Korean Name');
});

test('2026-12-10 r2 — GA1 단독 끝 길이 · GB13 --뜻 개인정보 · B1 BOM · GC1 일반 --실행 게시막기 · GC5~7 전각 번호 · 단축 링크 · 점 뒤 핸들', async () => {
  assert.match(손글('name/timeline.ts'), /const total = Math\.ceil\(Math\.max\(cta \+ VO\.cta \+ 0\.65, end \+ 2\.6\) \* 2\) \/ 2;/);
  const 손글씨원본 = fs.readFileSync(손글씨틀, 'utf8');
  assert.equal(손글씨원본.split(`replace(/^${String.fromCharCode(92)}uFEFF/, '')`).length - 1, 4, 'BOM 제거 네 곳 모두 이스케이프 꼴');
  assert.equal(손글씨원본.includes(String.fromCharCode(0xFEFF)), false, '날 BOM 글자 없음');
  const 손 = await 들이기(손글씨틀);
  for (const 글 of ['mail a@b.com', 'https://x.io', 'lin.ee/AbCdE', '@sakura', '０９０－１２３４－５６７８', '010 1234 5678']) assert.equal(손.뜻개인정보꼴(글), true, 글);
  for (const 글 of ['ánh sáng', '빛 · 밝음', 'эрдэнэ', '2026년']) assert.equal(손.뜻개인정보꼴(글), false, 글);
  const 마케팅 = 임시('r2손');
  assert.throws(() => 손.편세우기({ 편폴더: path.join(마케팅, 'LAB_손글씨이름_z_mn_20261215'), 이름: 'Номин', 변주: '뜻풀이', 뜻: 'DM lin.ee/AbCdE', ...손기본() }), 손오류(/--뜻에 이메일/));
  const 참 = await 들이기(참여틀);
  const 참편 = path.join(마케팅, 'LAB_참여그래픽_mn_20261215');
  fs.mkdirSync(path.join(참편, '게시'), { recursive: true });
  fs.writeFileSync(path.join(참편, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '예약됨', 시각: '2026-12-16T14:00:00+09:00' }] }));
  assert.throws(() => 참.편세우기({ 편폴더: 참편, ...참기본(마케팅), 실행: true }), (e) => e instanceof 참.편틀오류 && /예약 · 게시/.test(e.message));
  assert.equal(fs.existsSync(path.join(참편, '게시', '준비.json')), false, '제작 중을 새로 쓰지 않는다');
  for (const 원문 of ['電話は０９０－１２３４－５６７８', 'LINE lin.ee/AbCdE', 'naver.me/xYz1', 'DM...@sample_user']) {
    assert.throws(() => 참.내용정하기('댓글사연풀이', { 한글: '괜찮아요', 원문, 풀이: 'ok' }), 참.편틀오류, 원문);
  }
  assert.equal(참.내용정하기('댓글사연풀이', { 한글: '괜찮아요', 원문: 'mail me later', 풀이: 'ok' }).한글, '괜찮아요');
});

test('2026-12-10 r2 GG1 · GG5 · GG6 · GG8 — 손글씨이름 장부: 앞뒤 빈칸 이름 · 빈 음절 · 언어 칸 손상은 멈추고, 같은 이름 변이는 한 줄로, 바뀐 것 없으면 갱신 날짜를 지킨다', () => {
  const 항 = (더 = {}) => ({ 이름: 'Emma', 한글: '엠마', 음절: ['엠', '마'], 요청수: 1, 첫요청일: null, 최근요청일: null, 제작됨: false, ...더 });
  const 장부 = (더 = {}) => ({ schema: 'synk-handwriting-name-queue/v1', 언어: 'en', 후보: [항()], ...더 });
  assert.equal(수집.장부손상(장부(), 'en'), null);
  assert.match(String(수집.장부손상(장부({ 후보: [항({ 이름: 'Emma ' })] }), 'en')), /손상/, 'GG1 앞뒤 빈칸');
  assert.match(String(수집.장부손상(장부({ 후보: [항({ 음절: [] })] }), 'en')), /손상/, 'GG5 빈 음절');
  assert.match(String(수집.장부손상(장부({ 후보: [항({ 음절: ['엠', ' '] })] }), 'en')), /손상/, 'GG5 빈 음절 글자');
  for (const 언어 of [false, null, '', 'xx']) assert.match(String(수집.장부손상(장부({ 언어 }), 'en')), /언어 칸/, `GG6 ${JSON.stringify(언어)}`);
  const d = 임시('gg8');
  const f = path.join(d, '손글씨이름_후보_en.json');
  fs.writeFileSync(f, JSON.stringify({ ...장부(), 갱신: '2026-12-01', 후보: [항({ 이름: 'Emma', 요청수: 2 })] }, null, 2));
  수집.수집하기({ 입력: [{ text: 'emma', commentId: null }], 언어: 'en', 이름게시물: true, 후보파일: f, 마케팅폴더: d, 날짜: '2026-12-05' });
  const 뒤 = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.deepEqual(뒤.후보.map((x) => [x.이름, x.요청수]), [['Emma', 3]], 'GG1 대소문자 변이는 같은 줄');
  assert.equal(뒤.갱신, '2026-12-05');
  수집.수집하기({ 입력: [{ text: 'Nice!', commentId: null }], 언어: 'en', 이름게시물: true, 후보파일: f, 마케팅폴더: d, 날짜: '2026-11-30' });
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).갱신, '2026-12-05', 'GG8 더한 것이 없으면 과거 날짜로 덮지 않는다');
});

test('2026-12-09 r3 A5~A8 · GA11~GA14 — 구조적 개인정보 꼴(NFKC · 유니코드 숫자 · 스킴 없는 도메인 · 앞 문장부호 핸들), 복원한 기존 --뜻도 검사', async () => {
  const { 개인정보꼴 } = await 들이기(참여틀);
  const 손 = await 들이기(손글씨틀);
  const 걸림 = (글) => Boolean(개인정보꼴.find(([, re]) => re.test(글)));
  for (const 글 of ['other.im', 'contacts.page/mei', 'discord.gg/AbCdE', 'lit.link/sakura', 'linktr.ee', 'beacons.ai/user', 'ｈｔｔｐｓ：／／example．com',
    '０９０．１２３４．５６７８', '０９０―１２３４―５６７８', '٠١٢٣٤٥٦٧٨٩', 'DM-@sample_user', '--@user', '_@user', '+@user', 'DM...@user', '(@user)',
    'example.Com', 'Example.Com', 'Discord.Gg', 'DM...discord.gg/AbCdE', '０９０‐１２３４‐５６７８', '０９０–１２３４–５６７８', '090−1234−5678']) {
    assert.equal(걸림(글), true, 글);
    assert.equal(손.뜻개인정보꼴(글), true, `손 ${글}`);
  }
  for (const 글 of ['e.g. this', 'i.e. that', 'Dr.Kim', 'a.m.', 'p.m.', '3.14', 'Hello.World', 'synk.im/name']) assert.equal(걸림(글), false, 글);
  // A5 · GA11: --뜻을 생략해 준비.json에서 되살린 오염된 뜻도 멈춘다
  const 마케팅 = 임시('r3뜻');
  const 편 = path.join(마케팅, 'LAB_손글씨이름_안_vi_20261215');
  const 기본 = { 편폴더: 편, 언어: 'vi', 변주: '뜻풀이', 이름: 'Anh', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 부품자리: 부품없음() };
  손.편세우기({ ...기본, 뜻: 'ánh sáng' });
  const 준비파일 = path.join(편, '게시', '준비.json');
  const 준비 = JSON.parse(fs.readFileSync(준비파일, 'utf8'));
  fs.writeFileSync(준비파일, JSON.stringify({ ...준비, 손글씨이름: { ...준비.손글씨이름, 뜻: 'flower (name@example.test)' } }));
  assert.throws(() => 손.편세우기({ ...기본, 덮어쓰기: true }), 손오류(/개인정보/));
});

// ─────────────────────────────── 2026-12-10 공용 틀 승격 — v13 표지 · 6성 · 10이름 + 읽기 · 뜻 · 다중 소리 · 정지 0% ───────────────────────────────
test('참여그래픽틀 승격 ① — 새편.mjs가 Cover.tsx를 찍고 Root.tsx에 cover-<언어> 표지(1프레임 1080×1920)를 등록한다 · 기획에 표지 명령', async () => {
  const { 편세우기, 틀파일들 } = await 들이기(참여틀);
  assert.ok(틀파일들.includes('src/play/Cover.tsx'));
  const 뿌리글 = fs.readFileSync(path.join(참여원천, 'src', 'Root.tsx'), 'utf8');
  assert.match(뿌리글, /^import \{ Cover \} from '\.\/play\/Cover';$/m);
  assert.ok(뿌리글.includes('<Composition id={`cover-${CONFIG.lang}`} component={Cover} durationInFrames={1} fps={30} width={1080} height={1920} />'));
  assert.ok(뿌리글.includes('<Composition id={`play-${CONFIG.lang}`} component={Film}'), '영상 구성은 그대로');
  const 표지 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'Cover.tsx'), 'utf8');
  assert.match(표지, /^export const Cover: React\.FC = /m);
  // 안전선 — 글 자리는 모두 SAFE.left(72) · 폭 COL(836), 위 170 · 아래 줄 1492(+ 32px 한 줄 < 1580)
  for (const m of 표지.matchAll(/top=\{(\d+)\}/g)) assert.ok(Number(m[1]) >= 150 && Number(m[1]) <= 1500, `top ${m[1]}`);
  assert.doesNotMatch(표지, /left: (?!SAFE\.left)\d/, '왼쪽 자리는 안전선 72에서만');
  const 마케팅 = 임시('참표지');
  for (const [언어, 판] of [['mn', '01-ig-fb-mn'], ['ja', '01-ja']]) {
    const 편 = path.join(마케팅, `LAB_참여그래픽_${언어}_20261215`);
    const r = 편세우기({ 편폴더: 편, 언어, ...참기본(마케팅), 포맷: '생일한국이름', 실행: true });
    assert.ok(r.쓸것.includes('remotion/src/play/Cover.tsx'));
    for (const 안 of ['src/play/Cover.tsx', 'src/Root.tsx']) assert.ok(fs.readFileSync(path.join(편, 'remotion', ...안.split('/'))).equals(fs.readFileSync(path.join(참여원천, ...안.split('/')))), `${언어} ${안}`);
    assert.ok(fs.readFileSync(path.join(편, '기획.md'), 'utf8').includes(`npx remotion still src/index.ts cover-${언어} ../게시/${판}/cover.png`));
    assert.equal(r.준비.판[0].표지, `docs/마케팅/LAB_참여그래픽_${언어}_20261215/게시/${판}/cover.png`);
  }
});

test('참여그래픽틀 승격 ② — 생일한국이름은 config.ts에 monthPairs 6 · dayDigits 10 · example을 찍고(mn은 첫 편 카본 정본), 이름 하나에 생일이 5일 이상 겹친다(GB3 유지)', async () => {
  const { 편세우기, 생일표, 생일예시, 생일짝이름, 생일읽기표, 짝성표, 끝자리이름표, 달표, 날표, 생일이름 } = await 들이기(참여틀);
  // mn 정본 = 첫 편 copy.ts의 MONTHS · DAYS(카본 검수)와 글자까지 같다
  const 첫편 = fs.readFileSync(path.join(REPO, 'docs', '마케팅', 'LAB_참여그래픽_생일한국이름_mn_20261210', 'remotion', 'src', 'play', 'copy.ts'), 'utf8');
  const 첫달 = [...첫편.matchAll(/\{ label: '([^']+)', ko: '([^']+)', cyrl: '([^']+)' \}/g)].map((m) => ({ label: m[1], ko: m[2], reading: m[3] }));
  const 첫날 = [...첫편.matchAll(/\{ digit: '([^']+)', ko: '([^']+)', cyrl: '([^']+)', meaning: '([^']+)' \}/g)].map((m) => ({ digit: m[1], ko: m[2], reading: m[3], meaning: m[4] }));
  assert.equal(첫달.length, 6);
  assert.equal(첫날.length, 10);
  assert.deepEqual(생일표('mn'), { monthPairs: 첫달, dayDigits: 첫날 });
  assert.deepEqual(생일예시('mn', 7, 15), { month: 7, day: 15, surnameKo: '한', givenKo: '시우', reading: 'Хан Шиү', meaning: 'Ивээлт' }, '첫 편 예시 07 · 15 = 한시우');
  // 6개국 모두 6 · 10칸, 빈 읽기 · 뜻 없음, 한국어 칸은 언어와 상관없이 같다
  for (const 언어 of ['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']) {
    const 표 = 생일표(언어);
    assert.equal(표.monthPairs.length, 6, 언어);
    assert.equal(표.dayDigits.length, 10, 언어);
    assert.deepEqual(표.monthPairs.map((x) => x.ko), [...짝성표]);
    assert.deepEqual(표.dayDigits.map((x) => x.ko), [...끝자리이름표]);
    assert.deepEqual(표.monthPairs.map((x) => x.label), ['01 · 07', '02 · 08', '03 · 09', '04 · 10', '05 · 11', '06 · 12']);
    assert.deepEqual(표.dayDigits.map((x) => x.digit), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
    for (const x of [...표.monthPairs, ...표.dayDigits]) for (const v of Object.values(x)) assert.ok(typeof v === 'string' && v.trim() && !/[\r\n']/.test(v), `${언어} ${JSON.stringify(x)}`);
    assert.ok(생일읽기표[언어].검수);
  }
  // GB3 — 2달 묶음 · 끝자리 표도 이름 하나가 한 생일로 풀리지 않는다(60이름 · 2월 29일 해 기준 최소 5일)
  const 날수 = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const 모음 = new Map();
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 날수[m - 1]; d++) {
    const n = 생일짝이름(m, d);
    const 예 = 생일예시('en', m, d);
    assert.equal(`${예.surnameKo}${예.givenKo}`, n, `${m}-${d}`);
    assert.equal(예.givenKo, 끝자리이름표[(d - 1) % 10], `끝자리 ${d}`);
    모음.set(n, [...(모음.get(n) || []), `${m}-${d}`]);
  }
  assert.equal(모음.size, 60);
  for (const [n, 날들] of 모음) assert.ok(날들.length >= 5, `${n}: ${날들.length}일`);
  // 옛 표 · 생일이름은 하위 호환으로 그대로
  assert.equal(생일이름(12, 20), '강수아');
  assert.equal(달표.length, 12);
  assert.equal(날표.length, 31);
  // 편 config.ts — monthPairs · dayDigits · example(슬롯 날짜) + 옛 months · days, 대본 · 기획에 예시 · 생일 표
  const 마케팅 = 임시('참생일짝');
  for (const 언어 of ['mn', 'uz']) {
    const 편 = path.join(마케팅, `LAB_참여그래픽_${언어}_20261215`);
    const r = 편세우기({ 편폴더: 편, 언어, ...참기본(마케팅), 포맷: '생일한국이름', 실행: true });
    const 글 = fs.readFileSync(path.join(편, 'remotion', 'src', 'play', 'config.ts'), 'utf8');
    const 표 = 생일표(언어);
    for (const x of 표.monthPairs) assert.ok(글.includes(`{ label: '${x.label}', ko: '${x.ko}', reading: '${x.reading}' },`), `${언어} ${x.label}`);
    for (const x of 표.dayDigits) assert.ok(글.includes(`{ digit: '${x.digit}', ko: '${x.ko}', reading: '${x.reading}', meaning: '${x.meaning}' },`), `${언어} ${x.digit}`);
    const [, 월, 일] = /^\d{4}-(\d{2})-(\d{2})$/.exec(r.슬롯).map(Number);
    const 예 = 생일예시(언어, 월, 일);
    assert.ok(글.includes(`example: { month: ${월}, day: ${일}, surnameKo: '${예.surnameKo}', givenKo: '${예.givenKo}', reading: '${예.reading}', meaning: '${예.meaning}' },`), `${언어} example`);
    assert.match(글, /vo: \{ hook: '', ko: '', cta: '', bgm: '', months: '', days: '', example: '', koClips: \[\], sfx: \[\], duckWindows: \[\] \},/);
    const 줄 = (열쇠) => [...new RegExp(`${열쇠}: \\[([^\\]]*)\\]`).exec(글)[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    assert.deepEqual(줄('months'), [...달표]);
    assert.deepEqual(줄('days'), [...날표]);
    assert.ok(fs.readFileSync(path.join(편, '검문', `대본_${언어}.txt`), 'utf8').includes('[예시] '));
    assert.ok(fs.readFileSync(path.join(편, '기획.md'), 'utf8').includes('## 생일 표'));
    assert.equal(r.남은일.some((x) => x.startsWith('생일 표 읽기 · 뜻은 초안')), false, '6개국 모두 정본이라 초안 경고가 없다');
  }
  // 다른 포맷은 생일 표를 찍지 않고 vo도 예전 네 칸
  const 편2 = path.join(마케팅, 'LAB_참여그래픽_mn_20261220');
  편세우기({ 편폴더: 편2, ...참기본(마케팅), 포맷: '3초발음퀴즈', 실행: true });
  const 글2 = fs.readFileSync(path.join(편2, 'remotion', 'src', 'play', 'config.ts'), 'utf8');
  assert.doesNotMatch(글2, /monthPairs: \[|dayDigits: \[|example: \{/);
  assert.match(글2, /vo: \{ hook: '', ko: '', cta: '', bgm: '' \},/);
});

test('참여그래픽틀 승격 ③ — config.ts 타입은 설정글과 같고, 화면은 표 폴백 · 다중 소리 · 덕킹 · 정지 0% 흐름 · 예시 칸 막대를 갖는다', async () => {
  const { 설정형, 설정글, 원천표읽기 } = await 들이기(참여틀);
  const 틀설정 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'config.ts'), 'utf8');
  assert.ok(틀설정.replace(/\r\n/g, '\n').includes(설정형), '틀 config.ts 타입 = 설정글 타입');
  assert.ok(설정글({ 언어: 'mn', 형식: '참여그래픽', 포맷: '댓글한줄한글', 슬롯: '2026-12-16', 내용: { 한글: '', 발음: '', 원문: '', 풀이: '', 보기: [], 정답: null } }).includes(설정형));
  for (const 칸 of ['monthPairs?: MonthPair[];', 'dayDigits?: DayDigit[];', 'example?: PlayExample;', 'months?: string;', 'days?: string;', 'example?: string;', 'koClips?: PlayCue[];', 'sfx?: PlayCue[];', 'duckWindows?: [number, number][];', 'hook: string;', 'bgm: string;']) assert.ok(설정형.includes(칸), 칸);
  const 시간표 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'timeline.ts'), 'utf8');
  assert.match(시간표, /export const MONTH_PAIRS = CONFIG\.monthPairs && CONFIG\.monthPairs\.length \? CONFIG\.monthPairs : null;/);
  assert.match(시간표, /export const DAY_DIGITS = CONFIG\.dayDigits && CONFIG\.dayDigits\.length \? CONFIG\.dayDigits : null;/);
  assert.match(시간표, /CONFIG\.months\[month - 1\]/, '표가 없으면 옛 months 폴백');
  assert.match(시간표, /const ex = CONFIG\.example;/);
  // 흐름 빠르기 — 모든 장면 10~15px/s, 장면 반 길이 × 빠르기 < 60px(안전선 · 위 1px 선 196 여유)
  const 흐름 = /export const DRIFT: Record<SceneKind, number> = \{([^}]*)\};/.exec(시간표);
  assert.ok(흐름);
  const 빠르기 = Object.fromEntries([...흐름[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(Object.keys(빠르기).sort(), ['countdown', 'cta', 'days', 'example', 'hook', 'months', 'note', 'options', 'quote', 'write']);
  for (const [k, v] of Object.entries(빠르기)) assert.ok(v >= 10 && v <= 15, `${k} ${v}`);
  for (const [포맷, 장면] of Object.entries(원천표읽기().장면)) for (const x of 장면) assert.ok((x.sec / 2) * 빠르기[x.kind] < 60, `${포맷} ${x.kind}`);
  assert.equal(원천표읽기().장면.생일한국이름.reduce((n, x) => n + x.sec, 0).toFixed(1), '22.0', '첫 편 22초 장면표');
  const 필름 = fs.readFileSync(path.join(참여원천, 'src', 'play', 'Film.tsx'), 'utf8');
  assert.match(필름, /default: return <Drift s=\{s\} t=\{t\}><Body s=\{s\} t=\{t\} \/><\/Drift>;/, '격자 · 예시 밖 장면은 몸 전체가 흐른다');
  assert.match(필름, /rotate\(0\.01deg\)/);
  assert.match(필름, /width: COL \* Math\.min\(1, t \/ TOTAL\), height: 2, background: ACCENT/, '위 진행 줄');
  assert.match(필름, /width: 4, height: rowH, background: ACCENT/, '예시 칸 막대');
  assert.match(필름, /export const BGM_LOW = 0\.3;/);
  assert.match(필름, /export const BGM_HIGH = 0\.48;/);
  assert.match(필름, /export const BGM_FADE = 0\.8;/);
  for (const 칸 of ['CONFIG.vo.duckWindows', 'CONFIG.vo.koClips', 'CONFIG.vo.sfx', 'CONFIG.vo.months', 'CONFIG.vo.days', 'CONFIG.vo.example']) assert.ok(필름.includes(칸), 칸);
});
