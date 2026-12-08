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
const 시각다양성 = require('../tools/lib/시각다양성관문.js');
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
test('틀.json 「다른틀」에 두 전용 편틀 접두가 걸리고 기존 노래 · 퀴즈 · 예외는 그대로다', () => {
  const 틀 = 틀읽기();
  assert.equal(틀.다른틀.LAB_손글씨이름_, 'docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs');
  assert.equal(틀.다른틀.LAB_오팔린_, 'docs/마케팅/LAB_오팔린틀/틀/새편.mjs');
  assert.equal(틀.다른틀.LAB_노래_, 'docs/마케팅/LAB_노래틀/틀/새편.mjs');
  assert.equal(틀.다른틀.LAB_퀴즈_, 'docs/마케팅/LAB_퀴즈은행/틀/새편.mjs');
  assert.ok(틀.예외.LAB_몽골이름한글2_mn_20261207 && 틀.예외.LAB_오팔린인사_mn_20261207);
  assert.ok(다른틀찾기(틀, 'LAB_손글씨이름_아누진_mn_20261208'));
  assert.ok(다른틀찾기(틀, 'LAB_오팔린_억양_mn_20261209'));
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

// ─────────────────────────────── 오팔린 ───────────────────────────────
const 오팔린편 = (마케팅, 이름, prep) => {
  fs.mkdirSync(path.join(마케팅, 이름, '게시'), { recursive: true });
  if (prep) fs.writeFileSync(path.join(마케팅, 이름, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 형식: '오팔린실사', ...prep }));
};

test('오팔린 — 다음멤버고르기 · 다음포맷고르기: 직전과 같은 멤버 · 포맷이 이틀 잇달아 나오지 않고 포맷은 고르게 돈다', async () => {
  const { 다음멤버고르기, 다음포맷고르기, 멤버들, 포맷들 } = await 들이기(오팔린틀);
  assert.deepEqual([...멤버들], ['윤슬', '세린', '미아', '소이']);
  assert.deepEqual([...포맷들], ['한단어억양', '현지어인사', '교과서vs진짜POV', '귀테스트', 'K팝드라마속뜻']);
  assert.equal(다음멤버고르기([]), '윤슬');
  assert.equal(다음멤버고르기([{ 멤버: null }]), '윤슬', '전원(첫 인사) 편만 있으면 윤슬부터');
  assert.equal(다음멤버고르기([{ 멤버: '소이' }]), '윤슬', '끝에서 처음으로 돈다');
  assert.equal(다음멤버고르기([{ 멤버: '세린' }, { 멤버: null }]), '미아', '전원 편은 건너 마지막 1인 편의 다음');
  // 28일을 시뮬레이션 — 연속 0, 멤버 균등(7번씩), 포맷 균등(최대 - 최소 ≤ 1)
  const 앞 = [{ 멤버: null, 포맷: '현지어인사' }];
  for (let i = 0; i < 28; i++) {
    const 멤버 = 다음멤버고르기(앞), 포맷 = 다음포맷고르기(앞);
    const 직전 = 앞[앞.length - 1];
    assert.notEqual(멤버, 직전.멤버);
    assert.notEqual(포맷, 직전.포맷);
    앞.push({ 멤버, 포맷 });
  }
  const 셈 = (k) => 앞.slice(1).reduce((m, x) => m.set(x[k], (m.get(x[k]) || 0) + 1), new Map());
  assert.deepEqual([...셈('멤버').values()], [7, 7, 7, 7]);
  const 포맷셈 = [...셈('포맷').values()].concat();
  const 전체 = 포맷들.map((f) => (셈('포맷').get(f) || 0) + (f === '현지어인사' ? 1 : 0));
  assert.ok(Math.max(...전체) - Math.min(...전체) <= 1, `포맷 고르게: ${전체}`);
  assert.equal(포맷셈.length, 5);
  // 직전 포맷만 빼고 가장 덜 쓴 것(같으면 목록 차례)
  assert.equal(다음포맷고르기([{ 포맷: '현지어인사' }]), '한단어억양');
  assert.equal(다음포맷고르기([{ 포맷: '한단어억양' }, { 포맷: '현지어인사' }]), '교과서vs진짜POV');
});

test('오팔린 — 편세우기가 마케팅 폴더의 LAB_오팔린* 편을 날짜 차례로 읽어 순번을 정한다(틀 폴더 · 앞날이 아닌 편은 뺀다)', async () => {
  const { 편세우기, 오팔린편목록 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오순번');
  오팔린편(마케팅, 'LAB_오팔린인사_mn_20261207', { 슬롯: '2026-12-08', 오팔린포맷: '현지어인사' });
  오팔린편(마케팅, 'LAB_오팔린_귀_mn_20261209', { 슬롯: '2026-12-10', 출연멤버: '미아', 오팔린포맷: '귀테스트' });
  오팔린편(마케팅, 'LAB_오팔린_억양_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '세린', 오팔린포맷: '한단어억양' });
  오팔린편(마케팅, 'LAB_오팔린_미래_mn_20261230', { 슬롯: '2026-12-31', 출연멤버: '소이', 오팔린포맷: 'K팝드라마속뜻' });
  fs.mkdirSync(path.join(마케팅, 'LAB_오팔린틀', '틀'), { recursive: true });
  assert.deepEqual(오팔린편목록(마케팅).map((x) => x.이름), ['LAB_오팔린인사_mn_20261207', 'LAB_오팔린_억양_mn_20261208', 'LAB_오팔린_귀_mn_20261209', 'LAB_오팔린_미래_mn_20261230']);
  const r = 편세우기({ 편폴더: path.join(마케팅, 'LAB_오팔린_다음_mn_20261210'), 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.equal(r.슬롯, '2026-12-11');
  assert.equal(r.직전.이름, 'LAB_오팔린_귀_mn_20261209', '미래 칸 편은 직전이 아니다');
  assert.equal(r.다음.이름, 'LAB_오팔린_미래_mn_20261230', '슬롯보다 늦은 가장 이른 편이 다음 편');
  assert.equal(r.멤버, '윤슬', '미아 다음 차례는 소이지만 다음 편(소이)과 겹치니 한 칸 더 민다(GA10)');
  assert.equal(r.포맷, '교과서vs진짜POV', '귀테스트(직전)를 빼고 안 쓴 포맷 중 목록 차례');
  assert.deepEqual(r.남은일.filter((x) => /이틀 연속/.test(x)), []);
  // 직접 고른 멤버가 직전과 같으면 경고(시각 다양성 ㉘과 같은 말)
  const r2 = 편세우기({ 편폴더: path.join(마케팅, 'LAB_오팔린_같은_mn_20261210'), 멤버: '미아', 포맷: '귀테스트', 마케팅폴더: 마케팅, 기준건너뜀: true });
  assert.ok(r2.남은일.some((x) => /같은 멤버 미아/.test(x)) && r2.남은일.some((x) => /같은 포맷 귀테스트/.test(x)));
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_오팔린_x_mn_20261210'), 멤버: '누구', 마케팅폴더: 마케팅 }), /--멤버/);
  assert.throws(() => 편세우기({ 편폴더: path.join(마케팅, 'LAB_오팔린_x_mn_20261210'), 포맷: '없는포맷', 마케팅폴더: 마케팅 }), /--포맷/);
});

test('오팔린 — --실행: 기획(18~24초 · 5~7컷 칸표 · 캐스팅 · 체크리스트) · 준비.json(14:00 · 오팔린포맷 · 출연멤버) · 지시문 · 엔드카드 · 대본', async () => {
  const { 편세우기 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오실행');
  오팔린편(마케팅, 'LAB_오팔린인사_mn_20261207', { 슬롯: '2026-12-08', 오팔린포맷: '현지어인사' });
  const 편 = path.join(마케팅, 'LAB_오팔린_다음_mn_20261208');
  const r = 편세우기({ 편폴더: 편, 주제: '「진짜?」 네 가지 억양', 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.equal(r.멤버, '윤슬');
  assert.equal(r.포맷, '한단어억양');
  assert.ok(r.칸표.줄.length >= 5 && r.칸표.줄.length <= 7);
  assert.ok(r.칸표.총 >= 18 && r.칸표.총 <= 24, `${r.칸표.총}초`);
  for (const k of r.칸표.줄) {
    assert.ok(fs.statSync(path.join(편, '이미지지시문', `${k.컷}.txt`)).size > 100);
    assert.ok(fs.statSync(path.join(편, '영상지시문', `${k.컷}.txt`)).size > 100);
  }
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.match(기획, /## 칸표/);
  assert.match(기획, /F08/);
  assert.match(기획, /입모양검사\.py/);
  assert.match(기획, /마감레일\.mjs .*--음량마감 --입모양 --학습갱신/);
  assert.doesNotMatch(기획, /[A-Za-z]:[\\/]|\/home\//, '캐스팅 사진은 코드 · 파일 이름만');
  // 칸표 길이를 LAB이야기관문이 읽는다(권장 상한 26초 안)
  const { 칸표 } = 이야기관문.기획읽기(기획);
  assert.equal(칸표.칸.length, r.칸표.줄.length);
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.equal(준비.브랜드, 'LAB');
  assert.equal(준비.형식, '오팔린실사');
  assert.equal(준비.오팔린포맷, '한단어억양');
  assert.equal(준비.출연멤버, '윤슬');
  assert.equal(준비.슬롯, '2026-12-09');
  assert.deepEqual(준비.판.map((p) => p.계정), ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
  assert.deepEqual(판시각들(준비), Array(4).fill('2026-12-09T14:00:00+09:00'));
  assert.match(fs.readFileSync(path.join(편, '에셋', 'opalin_endcard.svg'), 'utf8'), /윤슬/);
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

test('오팔린 — 생성된 준비.json은 오팔린실사 · 포맷of · 14:00 slotTimeFindings · 시각 다양성 ㉘을 지난다(09:00으로 옮기면 slot-format-mismatch)', async () => {
  const { 편세우기 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오관문');
  오팔린편(마케팅, 'LAB_오팔린인사_mn_20261207', { 슬롯: '2026-12-08', 오팔린포맷: '현지어인사' });
  fs.mkdirSync(path.join(마케팅, 'LAB_오팔린틀', '틀'), { recursive: true });
  const 편 = path.join(마케팅, 'LAB_오팔린_다음_mn_20261208');
  편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  const bundle = 묶음.load(편);
  assert.equal(이야기관문.편형식판정(bundle.name, bundle.prep), '오팔린실사');
  assert.equal(포맷of(bundle.name, bundle.prep), '한단어억양');
  assert.deepEqual(이야기관문.storyFindings(bundle).filter((f) => f.level === '고칠 것'), []);
  assert.deepEqual(걸림(bundle), []);
  const 다양 = 시각다양성.visualDiversityFindings(bundle, { 마케팅폴더: 마케팅 });
  assert.deepEqual(다양.filter((f) => /^opalin-/.test(f.code)), [], '순번이 돌았으니 멤버 · 포맷 연속 없음');
  assert.equal(다양.filter((f) => f.code === 'visual-diversity-monotony').length, 0, '단조 경고 0건(CC5)');
  assert.deepEqual(다양.filter((f) => f.level === '고칠 것'), []);
  시각바꾸기(편, (t) => t.replace('T14:00', 'T09:00'));
  const 옮김 = 묶음.load(편);
  assert.ok(걸림(옮김).length === 4 && 걸림(옮김).every((x) => x.startsWith('고칠 것:slot-format-mismatch:')));
});

test('오팔린 엔드카드 — 1080×1920 SVG · 워드마크 · 멤버 · 포맷 · 몽골어 CTA, XML 특수문자 다섯 모두 이스케이프', async () => {
  const { 엔드카드SVG, xml이스케이프, 엔드카드쓰기, 안전선 } = await 들이기(엔드카드틀);
  assert.equal(xml이스케이프(`a&b<c>d"e'f\u0001`), 'a&amp;b&lt;c&gt;d&quot;e&apos;f');
  const 글 = 엔드카드SVG({ 멤버: '세린', 포맷: 'K팝드라마속뜻', CTA: `Tom & "Jerry" <script>alert('x')</script>` });
  assert.match(글, /viewBox="0 0 1080 1920"/);
  assert.match(글, /width="1080" height="1920"/);
  assert.match(글, /SYNK LAB × OPALIN/);
  assert.match(글, />세린</);
  assert.match(글, /SERIN/);
  assert.match(글, /K-pop · K-drama/);
  // 긴 CTA는 두 줄로 나뉘어도(GA13) 줄마다 이스케이프된다
  assert.match(글, /Tom &amp; &quot;Jerry&quot;/);
  assert.match(글, /&lt;script&gt;alert\(&apos;x&apos;\)&lt;\/script&gt;/);
  assert.doesNotMatch(글, /<script/);
  // 잘 짜인 XML — 텍스트 안에 날 & · < 가 남지 않는다
  for (const m of 글.matchAll(/>([^<]*)</g)) assert.doesNotMatch(m[1], /&(?!amp;|lt;|gt;|quot;|apos;)|</);
  // 글 기준선은 안전선 안(위 150 · 아래 320)
  for (const m of 글.matchAll(/<text [^>]*y="(\d+)"/g)) assert.ok(Number(m[1]) >= 안전선.위 && Number(m[1]) <= 1920 - 안전선.아래, m[0]);
  // 에펙_조립 계획에 바로 넣는 .svg 파일
  const f = path.join(임시('엔드'), '에셋', 'opalin_endcard.svg');
  const r = 엔드카드쓰기(f, { 멤버: '소이', 포맷: '귀테스트' });
  assert.ok(r.바이트 > 1000);
  assert.match(fs.readFileSync(f, 'utf8'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['opalin_endcard.svg'], '임시 파일이 남지 않는다');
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
  assert.deepEqual(키릴조각('Тэмүүлэн', [...'테물렌']), ['тэ', 'мүү', 'лэн']);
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
  assert.ok(r오.경고.some((x) => /LAB_오팔린/.test(x) && /순번/.test(x)));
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
  오팔린편(마케팅, 'LAB_오팔린_앞_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '세린', 오팔린포맷: '한단어억양' });
  오팔린편(마케팅, 'LAB_오팔린_뒤_mn_20261210', { 슬롯: '2026-12-11', 출연멤버: '미아', 오팔린포맷: '현지어인사' });
  fs.mkdirSync(path.join(마케팅, 'LAB_오팔린_깨짐_mn_20261201', '게시'), { recursive: true });
  fs.writeFileSync(path.join(마케팅, 'LAB_오팔린_깨짐_mn_20261201', '게시', '준비.json'), '{ 깨짐');
  const 편 = path.join(마케팅, 'LAB_오팔린_빈칸_mn_20261209');
  const r = 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.equal(r.슬롯, '2026-12-10');
  assert.equal(r.직전.이름, 'LAB_오팔린_앞_mn_20261208');
  assert.equal(r.다음.이름, 'LAB_오팔린_뒤_mn_20261210');
  assert.equal(r.멤버, '소이', '세린 다음 미아는 다음 편과 겹치니 소이');
  assert.ok(![r.직전.포맷, r.다음.포맷].includes(r.포맷), r.포맷);
  assert.ok(r.경고.some((x) => /깨진 준비\.json/.test(x) && /LAB_오팔린_깨짐/.test(x)));
  const 준비 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  assert.deepEqual(준비.판.map((p) => p.AI표시), [true, true, true, true]);
  // 체크리스트 명령은 저장소 뿌리 기준 경로(CA4)
  const 기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  assert.match(기획, /tools\/입모양검사\.py docs\/마케팅\/LAB_오팔린_빈칸_mn_20261209\/게시\/01-ig-fb-mn\/video\.mp4 .*--밖 docs\/마케팅\/LAB_오팔린_빈칸_mn_20261209\/게시\/01-ig-fb-mn\/video_입모양/);
  assert.match(기획, /마감레일\.mjs docs\/마케팅\/LAB_오팔린_빈칸_mn_20261209\/vfx_계획\.json --밖 docs\/마케팅\/LAB_오팔린_빈칸_mn_20261209\/vfx_마감 --편 docs\/마케팅\/LAB_오팔린_빈칸_mn_20261209 /);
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
  for (const 안 of 지킬) { const f = path.join(편, ...안.split('/')); fs.appendFileSync(f, `\n// 손으로 고침 ${안}\n`); 옛[안] = fs.readFileSync(f, 'utf8'); }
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

test('오팔린 — 같은 슬롯 날짜의 다른 편이 있으면 --덮어쓰기 없이 멈추고 덮어쓰기면 경고(GB1 · CB1) · 마케팅 폴더 순번 잠금(GB2 · CB2)', async () => {
  const { 편세우기, 편틀오류, 잠금경로 } = await 들이기(오팔린틀);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 마케팅 = 임시('오같은날');
  오팔린편(마케팅, 'LAB_오팔린_먼저_mn_20261208', { 슬롯: '2026-12-09', 출연멤버: '윤슬', 오팔린포맷: '한단어억양' });
  const 편 = path.join(마케팅, 'LAB_오팔린_둘째_mn_20261208');
  assert.throws(() => 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 기준건너뜀: true }), (e) => e instanceof 편틀오류 && /같은 슬롯\(2026-12-09 14:00\)/.test(e.message) && /LAB_오팔린_먼저/.test(e.message));
  assert.equal(fs.existsSync(편), false);
  const r = 편세우기({ 편폴더: 편, 마케팅폴더: 마케팅, 덮어쓰기: true, 기준건너뜀: true });
  assert.ok(r.경고.some((x) => /같은 슬롯/.test(x)), r.경고.join('\n'));
  // 마케팅 폴더 순번 잠금을 다른 실행이 쥐고 있으면 멈추고 아무것도 쓰지 않는다
  const 편2 = path.join(마케팅, 'LAB_오팔린_셋째_mn_20261209');
  const 잠금폴더 = 임시('오순번잠금');
  const 쥔 = OS잠금(잠금경로(마케팅, { 잠금폴더 }));
  try {
    assert.ok(!쥔.busy);
    assert.throws(() => 편세우기({ 편폴더: 편2, 마케팅폴더: 마케팅, 실행: true, 기준건너뜀: true, 잠금폴더, 잠금기다림ms: 0 }), (e) => e instanceof 편틀오류 && /오팔린 순번/.test(e.message));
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
  // GB5 — 덮어쓰기 중간 실패: 바꾼 파일 · 지울 옛 지시문 모두 원상 복구, 임시 · 백업 없음
  for (const 칸 of ['이미지지시문', '영상지시문']) { fs.writeFileSync(path.join(편, 칸, 'C07.txt'), '옛 C07'); fs.writeFileSync(path.join(편, 칸, 'C00.txt'), '표지 메모'); }
  const 옛기획 = fs.readFileSync(path.join(편, '기획.md'), 'utf8');
  const 옛C01 = fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8');
  const 고리 = (안) => { if (안 === '게시/준비.json') throw new Error('시험 실패 주입'); };
  assert.throws(() => 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true, 시험고리: 고리 }), /시험 실패 주입/);
  assert.equal(fs.readFileSync(path.join(편, '기획.md'), 'utf8'), 옛기획);
  assert.equal(fs.readFileSync(path.join(편, '이미지지시문', 'C01.txt'), 'utf8'), 옛C01);
  assert.equal(fs.readFileSync(path.join(편, '이미지지시문', 'C07.txt'), 'utf8'), '옛 C07');
  assert.equal(JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).오팔린포맷, '한단어억양');
  assert.deepEqual(남은임시(편), []);
  // GB6 — 성공하면 초과 번호(C07 · C06)만 지우고 C00은 남긴다
  const r = 편세우기({ 편폴더: 편, 포맷: '현지어인사', 마케팅폴더: 마케팅, 덮어쓰기: true, 실행: true, 잠금폴더: 시험잠금, 기준건너뜀: true });
  assert.deepEqual(r.지울것, ['이미지지시문/C06.txt', '이미지지시문/C07.txt', '영상지시문/C06.txt', '영상지시문/C07.txt']);
  for (const 칸 of ['이미지지시문', '영상지시문']) assert.deepEqual(fs.readdirSync(path.join(편, 칸)).sort(), ['C00.txt', 'C01.txt', 'C02.txt', 'C03.txt', 'C04.txt', 'C05.txt']);
  assert.deepEqual(남은임시(편), []);
});

test('오팔린편목록 — 틀 · 은행 폴더 제외(GB9) · 읽기 오류는 빈 목록으로 삼키지 않음(GB10) · 준비.json 날짜도 달력 검증(GB11)', async () => {
  const { 오팔린편목록, 편틀오류 } = await 들이기(오팔린틀);
  const 마케팅 = 임시('오목록');
  오팔린편(마케팅, 'LAB_오팔린은행', { 슬롯: '2026-12-01', 출연멤버: '윤슬' });
  오팔린편(마케팅, 'LAB_오팔린_새틀', { 슬롯: '2026-12-01', 출연멤버: '윤슬' });
  오팔린편(마케팅, 'LAB_오팔린_없는날_mn_20261205', { 슬롯: '2026-02-30', 날짜: '2026-13-01', 출연멤버: '세린' });
  오팔린편(마케팅, 'LAB_오팔린_정상_mn_20261206', { 슬롯: '2026-12-07', 출연멤버: '미아' });
  const 목록 = 오팔린편목록(마케팅);
  assert.deepEqual(목록.map((x) => [x.이름, x.날짜]), [['LAB_오팔린_없는날_mn_20261205', '2026-12-05'], ['LAB_오팔린_정상_mn_20261206', '2026-12-07']]);
  assert.deepEqual(오팔린편목록(path.join(마케팅, '없는폴더')), [], '없는 폴더만 빈 목록');
  const 파일 = path.join(마케팅, '파일.txt');
  fs.writeFileSync(파일, 'x');
  assert.throws(() => 오팔린편목록(파일), (e) => e instanceof 편틀오류 && /마케팅 폴더를 읽지 못했다/.test(e.message));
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
  const c3 = 실행(f, '--멤버', '세린');
  assert.equal(c3.status, 1);
  assert.match(c3.stderr, /덮어쓰기/);
  const c4 = 실행(f, '--멤버', '세린', '--덮어쓰기');
  assert.equal(c4.status, 0, c4.stderr);
  assert.match(fs.readFileSync(f, 'utf8'), /SERIN/);
});
