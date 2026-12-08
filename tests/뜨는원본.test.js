'use strict';

// 뜨는 원본(tools/수요스캔/뜨는원본.js) — 네트워크 없이 본다. API는 가짜 부르개, 영상 숫자는 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 뜨는 = require('../tools/수요스캔/뜨는원본.js');

const vid = (글자, n) => `${글자}${String(n).padStart(10, '0')}`.slice(0, 11);

/** 가짜 API부르개 — search 인자를 모으고, 검색어마다 영상 하나를 돌려준다 */
function 가짜api() {
  const 검색들 = [];
  const api = {
    셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
    async 부르기(자원, 값) {
      this.셈.호출 += 1;
      검색들.push({ 자원, ...값 });
      return { 상태: '됨', 몸: { items: [{ id: { videoId: vid('v', 검색들.length) } }] } };
    },
    async 영상들(ids) {
      this.셈.호출 += Math.ceil(ids.length / 50);
      return { 상태: '됨', 상세: new Map(ids.map(id => [id, { id, 조회: 4000, 좋아요: 400, 댓글수: 10, 길이: 30, 날짜: '2026-11-01', 채널id: 'UC' + id, 채널이름: '가', 제목: '합성' }])) };
    },
    async 채널들(ids) { this.셈.호출 += 1; return new Map(ids.map(id => [id, { 구독: 1000 }])); },
    async 쇼츠목록() { this.셈.호출 += 1; return { 상태: '됨', ids: [] }; },
  };
  return { api, 검색들 };
}

const 설정 = () => ({
  회차당: 12, 하루몫: 3500, 검색뒤여유: 300, 기본지역: 'KR', 기본언어: 'ko',
  갈래: {
    'AI 활용': { 몫: 2, 어: ['클로드', 'AI 활용', 'AI 프롬프트'] },
    '옛 모양': ['엑셀 자동화'],
    'LAB 영어': { 몫: 2, 지역: null, 언어: 'en', 최소: 3000, 어: ['learn korean', 'living in korea', 'korean slang'] },
    'LAB 몽골': { 몫: 1, 지역: null, 언어: 'mn', 최소: 1000, 어: ['Солонгост сурах'] },
  },
  누적: [],
});

const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), '뜨는원본-'));
const 서울정오 = Date.parse('2026-11-02T12:00:00+09:00');

test('갈래별 지역 · 언어가 search.list 인자로 간다 — 한국 갈래는 KR · ko, LAB은 지역 제한 없이 en · mn', async () => {
  const 폴더 = 임시();
  const { api, 검색들 } = 가짜api();
  const r = await 뜨는.돌리기({ ...뜨는.인자(['--출력', 폴더]) }, { api, 설정: 설정(), 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  const 찾기 = q => 검색들.find(s => s.q === q);
  assert.equal(찾기('클로드').regionCode, 'KR');
  assert.equal(찾기('클로드').relevanceLanguage, 'ko');
  assert.equal(찾기('엑셀 자동화').regionCode, 'KR', '옛 배열 모양 갈래는 설정 기본 지역');
  assert.equal(찾기('엑셀 자동화').relevanceLanguage, 'ko');
  assert.ok(!('regionCode' in 찾기('learn korean')), 'LAB 영어는 regionCode를 보내지 않는다');
  assert.equal(찾기('learn korean').relevanceLanguage, 'en');
  assert.ok(!('regionCode' in 찾기('Солонгост сурах')));
  assert.equal(찾기('Солонгост сурах').relevanceLanguage, 'mn');
  for (const s of 검색들) {
    assert.equal(s.자원, 'search');
    assert.equal(s.order, 'viewCount');
    assert.equal(s.videoDuration, 'short');
  }
  // 몫: AI 활용 2 · 옛 모양 전부(1) · LAB 영어 2 · LAB 몽골 1 = 6, 몫 밖 검색어는 부르지 않는다
  assert.deepEqual(검색들.map(s => s.q), ['클로드', '엑셀 자동화', 'learn korean', 'Солонгост сурах', 'AI 활용', 'living in korea']);
  assert.equal(r.검색.length, 6);
  // 갈래 최소 조회 — 합성 영상은 모두 4,000회라 한국 갈래(기본 5,000)에선 빠지고 LAB(3,000 · 1,000)에서만 남는다(배수는 쇼츠 목록이 없어 판정 밖)
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8'));
  assert.equal(결과.api.단위, 6 * 100 + (결과.api.호출 - 6));
  assert.match(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), /LAB 영어 2번\(지역 제한 없이 · en\)/);
});

test('--어 --갈래는 그 갈래의 지역 · 언어로 찾는다', async () => {
  const 폴더 = 임시();
  const { api, 검색들 } = 가짜api();
  await 뜨는.돌리기(뜨는.인자(['--출력', 폴더, '--어', 'moving to seoul', '--갈래', 'LAB 영어', '--이름', '시험']), { api, 설정: 설정(), 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  assert.equal(검색들.length, 1);
  assert.equal(검색들[0].q, 'moving to seoul');
  assert.ok(!('regionCode' in 검색들[0]));
  assert.equal(검색들[0].relevanceLanguage, 'en');
  assert.ok(fs.existsSync(path.join(폴더, '뜨는원본_시험.md')));
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더, '--갈래', '없는 갈래']), { api, 설정: 설정(), 장부: path.join(폴더, '단위.json') }), /설정에 없는 갈래/);
});

test('회차당이 몫 합보다 작으면 갈래마다 고르게 빠진다', () => {
  const 차례 = 뜨는.검색차례(설정().갈래, 4, 설정());
  assert.deepEqual(차례.map(c => c.갈래), ['AI 활용', '옛 모양', 'LAB 영어', 'LAB 몽골']);
  assert.equal(차례[2].지역, null);
  assert.equal(차례[2].최소, 3000);
});

test('하루 몫 — 같은 태평양 날짜에 이미 쓴 단위가 있으면 넘기 전에 검색을 그치고, 장부에 더한다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 오늘 = 뜨는.태평양날짜(서울정오);
  assert.equal(오늘, '2026-11-01', '서울 11-02 정오는 태평양 11-01(한도는 서울 17시에 풀린다)');
  fs.writeFileSync(장부, JSON.stringify({ [오늘]: 3050, '2026-10-01': 900 }));
  const { api, 검색들 } = 가짜api();
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정: 설정(), 장부, 지금: () => 서울정오 });
  // 3,050 + 100 + 여유 300 = 3,450 ≤ 3,500 → 한 번, 두 번째는 3,050 + 100 + 100 + 300 > 3,500
  assert.equal(검색들.length, 1);
  assert.ok(r.못잼.some(s => /하루 몫 3500단위/.test(s) && /검색 5번을 건너뜀/.test(s)));
  const 뒤 = JSON.parse(fs.readFileSync(장부, 'utf8'));
  assert.equal(뒤[오늘], 3050 + r.api.단위);
  assert.ok(!('2026-10-01' in 뒤), '14일 넘은 날은 버린다');
  // 다른 태평양 날(서울 17시 뒤)은 새 몫
  const 다음 = 가짜api();
  await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 다음.api, 설정: 설정(), 장부, 지금: () => Date.parse('2026-11-02T18:00:00+09:00') });
  assert.equal(다음.검색들.length, 6);
});

test('실제 설정 — 회차 16번 안(12-07 몽골 몫 1 → 3), 갈래마다 지역 · 언어, LAB은 지역 제한 없이, 하루 몫이 LAB 한도 안', () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  const 차례 = 뜨는.검색차례(실제.갈래, 실제.회차당, 실제);
  assert.ok(차례.length <= 16);
  // 한 회차 최악 단위를 설정에서 센다(12-07 교차 검수 GA7) — 검색 + videos.list(검색 50편씩 + 누적편상한) + channels.list + 채널마다 playlistItems · videos.list
  const 채널 = 실제.평소채널상한;
  // + 핸들 제외로 빠진 자리를 메우는 channels.list 보충(많아야 2번 · 50곳씩, 교차 검수 CB1 · GB15)
  const 뒤 = Math.ceil((실제.회차당 * 50 + 실제.누적편상한) / 50) + Math.ceil(채널 / 50) + 2 + 채널 * 2;
  assert.ok(Number.isInteger(채널) && 채널 > 0 && Number.isInteger(실제.누적편상한) && 실제.누적편상한 > 0, '검색 뒤 단위에 끝이 있다');
  assert.deepEqual(뜨는.회차최악(실제), { 검색: 실제.회차당 * 100, 영상: Math.ceil((실제.회차당 * 50 + 실제.누적편상한) / 50), 채널목록: Math.ceil(채널 / 50), 채널보충: 2, 쇼츠: 채널 * 2, 뒤, 합: 실제.회차당 * 100 + 뒤,
    검색호출수: 실제.회차당, 일반조회단위: 뒤 }, '가중 예산(합)과 search.list 번 · 일반 조회 단위를 따로(12-07 v2 확인 검수 GC12)');
  assert.ok(실제.검색뒤여유 >= 뒤, `검색뒤여유 ${실제.검색뒤여유} ≥ 검색 뒤 최악 ${뒤} — 회차 하나가 하루 몫을 넘지 않는다`);
  // 둘째 회차의 마지막 검색 앞 검사: 첫 회차 최악 + (회차당 - 1) × 100 + 100 + 검색뒤여유 ≤ 하루몫
  assert.ok(뜨는.회차최악(실제).합 + 실제.회차당 * 100 + 실제.검색뒤여유 <= 실제.하루몫, '하루 두 회차 모두 검색을 끝까지 돈다');
  assert.equal(차례.filter(c => c.갈래 === 'LAB 몽골').length, 3);
  for (const g of ['LAB 영어', 'LAB 몽골']) assert.ok(뜨는.갈래칸(실제.갈래[g], 실제).제외?.채널.includes('cocomelon'), `${g} 제외채널`);
  assert.ok(실제.회차당 * 100 + 실제.검색뒤여유 <= 실제.하루몫, '기본 한 회차는 하루 몫 안');
  assert.ok(실제.하루몫 <= 5000, 'LAB 프로젝트 10,000단위 가운데 업로드 · 자막 몫을 남긴다');
  const 갈래들 = new Set(차례.map(c => c.갈래));
  for (const g of ['AI 활용', '1인 창업', '업무 자동화', 'AI 사고', 'LAB 영어', 'LAB 몽골']) assert.ok(갈래들.has(g), `${g} 갈래가 회차에 든다`);
  for (const c of 차례.filter(c => c.갈래.startsWith('LAB'))) assert.equal(뜨는.검색값(c, 'x').regionCode, undefined);
  assert.equal(뜨는.검색값(차례.find(c => c.갈래 === 'LAB 영어'), 'x').relevanceLanguage, 'en');
  assert.equal(뜨는.검색값(차례.find(c => c.갈래 === 'AI 활용'), 'x').regionCode, 'KR');
});

// ── --지문상위 N — 튄 편 상위 N편의 소리(tools/미디어지문.js). 받기 · 지문은 가짜로 주입한다 ──
/** 튄 편이 나오는 가짜 API — 검색마다 10만 회 편 하나, 그 채널 평소 쇼츠는 1,000회 */
function 튄api() {
  let n = 0;
  return {
    셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
    async 부르기() { this.셈.호출 += 1; n += 1; return { 상태: '됨', 몸: { items: [{ id: { videoId: vid('t', n) } }] } }; },
    async 영상들(ids) {
      this.셈.호출 += 1;
      return { 상태: '됨', 상세: new Map(ids.map(id => [id, id.startsWith('t')
        ? { id, 조회: 100000 + Number(id.slice(1)), 좋아요: 5000, 댓글수: 10, 길이: 30, 날짜: '2026-11-01', 채널id: 'UC' + id, 채널이름: '가', 제목: '합성' }
        : { id, 조회: 1000 }])) };
    },
    async 채널들(ids) { this.셈.호출 += 1; return new Map(ids.map(id => [id, { 구독: 1000 }])); },
    async 쇼츠목록(채널id) { this.셈.호출 += 1; return { 상태: '됨', ids: Array.from({ length: 6 }, (_, i) => vid('p' + 채널id.slice(-2), i)) }; },
  };
}
const 한갈래 = () => ({ 회차당: 3, 하루몫: 3500, 검색뒤여유: 300, 갈래: { 'AI 활용': { 어: ['가', '나', '다'] } }, 누적: [] });

test('--지문상위 기본 0 — 소리를 재지 않고 표도 예전 그대로', async () => {
  const 폴더 = 임시();
  assert.equal(뜨는.인자([]).지문상위, 0);
  assert.equal(뜨는.인자(['--지문상위', '2']).지문상위, 2);
  let 불림 = 0;
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 튄api(), 설정: 한갈래(), 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오, 소리재기: async () => { 불림 += 1; return {}; } });
  assert.equal(r.튄.length, 3);
  assert.equal(불림, 0);
  const md = fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8');
  assert.ok(!/소리 \|/.test(md));
  assert.ok(!('소리' in JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8')).튄[0]));
});

test('--지문상위 2 — 상위 두 편만 소리 칸, 한 편이 실패해도 목록 · 다른 편은 남는다', async () => {
  const 폴더 = 임시();
  const 잰 = [];
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더, '--지문상위', '2']), { api: 튄api(), 설정: 한갈래(), 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오,
    소리재기: async (id) => { 잰.push(id); if (잰.length === 2) throw new Error('yt-dlp 막힘'); return { BGM의존의심: true, 첫3초소리사건있음: false, 분당밀도: 0.5, 컷간격중앙초: 2.1 }; } });
  assert.equal(잰.length, 2);
  assert.deepEqual(잰, r.튄.slice(0, 2).map(p => p.id), '배수 높은 순 상위 두 편');
  assert.equal(r.튄.length, 3, '후보 목록은 그대로');
  assert.ok(r.못잼.some(s => /^소리 .+ — yt-dlp 막힘$/.test(s)));
  const j = JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8'));
  assert.deepEqual(j.튄[0].소리, { BGM의존의심: true, 첫3초소리사건있음: false, 분당밀도: 0.5, 컷간격중앙초: 2.1 });
  assert.deepEqual(j.튄[1].소리, { 못잼: 'yt-dlp 막힘' });
  assert.ok(!('소리' in j.튄[2]));
  const md = fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8');
  assert.match(md, /\| 제목 \| 소리 \|/);
  assert.match(md, /BGM 의존 의심 · 첫 3초 효과음 없음 · 분당 0.5개 · 컷 2.1초 \|/);
  assert.match(md, /못 잼\(yt-dlp 막힘\) \|/);
});

test('소리재기 — 받은 영상은 재고 나면 지우고(실패해도), 요약 네 칸만 돌려준다', async () => {
  const 뿌리 = 임시();
  let 받은폴더 = null;
  const 받기 = (id, 폴더) => { 받은폴더 = 폴더; const f = path.join(폴더, '원본.mp4'); fs.writeFileSync(f, id); return f; };
  const 지문뽑기 = (f) => { assert.ok(fs.existsSync(f)); return { 시각: { 컷간격중앙초: 1.5 }, 효과음: { 분석가능: true, BGM의존의심: false, 첫3초소리사건있음: true, 분당밀도: 12.3, 사건: [{ 태그: 'x' }] } }; };
  const r = await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기, 지문뽑기 });
  assert.deepEqual(r, { BGM의존의심: false, 첫3초소리사건있음: true, 분당밀도: 12.3, 컷간격중앙초: 1.5 });
  assert.ok(path.basename(받은폴더).startsWith('synk-viral-fp-'));
  assert.equal(fs.existsSync(받은폴더), false);
  const 못들음 = await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기, 지문뽑기: () => ({ 시각: {}, 효과음: { 분석가능: false, 까닭: 'earshot 없음' } }) });
  assert.equal(못들음.효과음못들음, 'earshot 없음');
  assert.equal(뜨는.소리글(못들음), '효과음 못 들음');
  await assert.rejects(뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기, 지문뽑기: () => { throw new Error('고장'); } }), /고장/);
  assert.equal(fs.existsSync(받은폴더), false, '실패해도 지운다');
  assert.deepEqual(fs.readdirSync(뿌리), []);
});

test('소리 표 — earshot이 못 들었으면 컷 간격 옆에 「효과음 못 들음」을 밝힌다(12-07 교차 검수 P2)', async () => {
  assert.equal(뜨는.소리글({ BGM의존의심: null, 첫3초소리사건있음: null, 분당밀도: null, 컷간격중앙초: 1.8, 효과음못들음: 'earshot 없음' }), '컷 1.8초 · 효과음 못 들음');
  assert.equal(뜨는.소리글({ 컷간격중앙초: 2, 효과음못들음: true }), '컷 2초 · 효과음 못 들음');
  assert.equal(뜨는.소리글({ BGM의존의심: false, 첫3초소리사건있음: true, 분당밀도: 3, 컷간격중앙초: 2 }), '첫 3초 효과음 있음 · 분당 3개 · 컷 2초', '들었으면 붙이지 않는다');
  const 폴더 = 임시();
  await 뜨는.돌리기(뜨는.인자(['--출력', 폴더, '--지문상위', '1']), { api: 튄api(), 설정: 한갈래(), 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오,
    소리재기: async () => ({ BGM의존의심: null, 첫3초소리사건있음: null, 분당밀도: null, 컷간격중앙초: 1.8, 효과음못들음: 'earshot 없음' }) });
  assert.match(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), /\| 컷 1\.8초 · 효과음 못 들음 \|/);
});

test('API 단위 장부 — 소리 재기 전에 먼저 적는다(소리 재다 끊겨도 단위가 남는다, 12-07 교차 검수 P1)', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  let 잴때장부 = null;
  await 뜨는.돌리기(뜨는.인자(['--출력', 폴더, '--지문상위', '1']), { api: 튄api(), 설정: 한갈래(), 장부, 지금: () => 서울정오,
    소리재기: async () => { 잴때장부 = JSON.parse(fs.readFileSync(장부, 'utf8')); throw new Error('끊김 흉내'); } });
  const 날 = Object.keys(잴때장부);
  assert.equal(날.length, 1);
  assert.ok(잴때장부[날[0]] > 0, '소리 재기 전에 이미 API 단위가 장부에 있다');
  assert.deepEqual(JSON.parse(fs.readFileSync(장부, 'utf8')), 잴때장부, '끝에 다시 더하지 않는다(두 번 세지 않음)');
});

test('소리재기 끊김 — SIGINT · SIGTERM이 오면 받은 영상 폴더를 지우고 130 · 143으로 끝내며, 끝나면 손잡이를 푼다(12-07 교차 검수 P1)', async () => {
  const { EventEmitter } = require('node:events');
  for (const [sig, 코드] of [['SIGINT', 130], ['SIGTERM', 143]]) {
    const 뿌리 = 임시();
    const 신호곳 = new EventEmitter();
    let 받은폴더 = null, 끝 = null;
    const 받기 = (id, 폴더) => { 받은폴더 = 폴더; const f = path.join(폴더, '원본.mp4'); fs.writeFileSync(f, id); assert.equal(신호곳.listenerCount(sig), 1, '받는 동안 손잡이가 달려 있다'); 신호곳.emit(sig, sig); return f; };
    await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기, 지문뽑기: () => ({ 시각: {}, 효과음: {} }), 신호곳, 끝내기: (c) => { 끝 = c; } });
    assert.equal(끝, 코드);
    assert.equal(fs.existsSync(받은폴더), false, '끊겨도 남의 영상을 남기지 않는다');
    assert.equal(신호곳.listenerCount('SIGINT') + 신호곳.listenerCount('SIGTERM'), 0);
  }
  // 정상으로 끝나도 손잡이를 남기지 않는다(실제 process)
  const 앞 = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
  const 뿌리 = 임시();
  await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기: (id, 폴더) => { const f = path.join(폴더, 'a.mp4'); fs.writeFileSync(f, 'x'); return f; }, 지문뽑기: () => ({ 시각: {}, 효과음: {} }) });
  assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], 앞);
});

test('소리재기 고아 정리 — 2시간 지난 synk-viral-fp-* 폴더만 지우고 새 폴더 · 다른 이름은 둔다', async () => {
  const 뿌리 = 임시();
  const 옛 = path.join(뿌리, 'synk-viral-fp-old123'), 새 = path.join(뿌리, 'synk-viral-fp-new456'), 남 = path.join(뿌리, 'other-old');
  for (const d of [옛, 새, 남]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, '원본.mp4'), 'x'); fs.writeFileSync(path.join(d, 뜨는.주인표), JSON.stringify({ tool: 'tools/수요스캔/뜨는원본.js', dir: path.resolve(d), pid: 1 })); }
  const 세시간전 = new Date(Date.now() - 3 * 3600e3);
  fs.utimesSync(옛, 세시간전, 세시간전);
  fs.utimesSync(남, 세시간전, 세시간전);
  await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기: (id, 폴더) => { const f = path.join(폴더, 'a.mp4'); fs.writeFileSync(f, 'x'); return f; }, 지문뽑기: () => ({ 시각: {}, 효과음: {} }) });
  assert.equal(fs.existsSync(옛), false, '2시간 지난 고아는 지운다');
  assert.equal(fs.existsSync(새), true, '다른 회차가 쓰는 중일 수 있는 새 폴더는 둔다');
  assert.equal(fs.existsSync(남), true, '이름이 다른 폴더는 건드리지 않는다');
  assert.equal(뜨는.고아치우기(path.join(뿌리, '없는 폴더')), 0);
});

test('소리재기 고아 정리 — 이름만 synk-viral-fp-로 시작하고 주인표가 없는 남의 폴더는 2시간이 지나도 지우지 않는다(12-07 2차 교차 검수 P1)', async () => {
  const 뿌리 = 임시();
  const 남의백업 = path.join(뿌리, 'synk-viral-fp-backup-2026');
  fs.mkdirSync(남의백업);
  fs.writeFileSync(path.join(남의백업, '중요.txt'), '지우면 안 됨');
  const 세시간전 = new Date(Date.now() - 3 * 3600e3);
  fs.utimesSync(남의백업, 세시간전, 세시간전);
  assert.equal(뜨는.고아치우기(뿌리), 0);
  assert.equal(fs.readFileSync(path.join(남의백업, '중요.txt'), 'utf8'), '지우면 안 됨');
  // 이 도구가 만든 폴더에는 주인표가 있다 — 재는 동안 표가 폴더 안에 있다
  let 표있음 = null;
  await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기: (id, 폴더) => { 표있음 = fs.existsSync(path.join(폴더, 뜨는.주인표)); const f = path.join(폴더, 'a.mp4'); fs.writeFileSync(f, 'x'); return f; }, 지문뽑기: () => ({ 시각: {}, 효과음: {} }) });
  assert.equal(표있음, true);
  assert.equal(fs.existsSync(남의백업), true, '소리재기 앞의 고아 정리도 남의 폴더를 건드리지 않는다');
});

test('소리재기 고아 정리 — 주인표째 다른 이름으로 복사한 백업 · 옛 글 표 · 다른 도구 표는 지우지 않는다(12-07 3차 교차 검수 P1)', async () => {
  const 뿌리 = 임시();
  // 이 도구가 실제로 쓰는 표 모양을 그대로 얻는다
  let 진짜표 = null, 진짜폴더 = null;
  await 뜨는.소리재기('abcdefghijk', { 임시뿌리: 뿌리, 받기: (id, 폴더) => { 진짜폴더 = 폴더; 진짜표 = fs.readFileSync(path.join(폴더, 뜨는.주인표), 'utf8'); const f = path.join(폴더, 'a.mp4'); fs.writeFileSync(f, 'x'); return f; }, 지문뽑기: () => ({ 시각: {}, 효과음: {} }) });
  const 표 = JSON.parse(진짜표);
  assert.equal(표.tool, 'tools/수요스캔/뜨는원본.js');
  assert.equal(path.resolve(표.dir), path.resolve(진짜폴더));
  assert.equal(표.pid, process.pid);

  const 세시간전 = new Date(Date.now() - 3 * 3600e3);
  const 만들기 = (이름, 표글) => { const d = path.join(뿌리, 이름); fs.mkdirSync(d); fs.writeFileSync(path.join(d, '중요.txt'), '지우면 안 됨'); fs.writeFileSync(path.join(d, 뜨는.주인표), 표글); fs.utimesSync(d, 세시간전, 세시간전); return d; };
  const 원래자리 = path.join(뿌리, 'synk-viral-fp-orig01');
  const 복사본 = 만들기('synk-viral-fp-backup-2026', JSON.stringify({ tool: 'tools/수요스캔/뜨는원본.js', dir: 원래자리, pid: 1 }));
  const 옛글표 = 만들기('synk-viral-fp-oldtext', 'tools/수요스캔/뜨는원본.js pid 1\n');
  const 남의도구 = 만들기('synk-viral-fp-other', JSON.stringify({ tool: 'tools/다른도구.js', dir: path.join(뿌리, 'synk-viral-fp-other'), pid: 1 }));
  const 진짜고아 = path.join(뿌리, 'synk-viral-fp-real01');
  만들기('synk-viral-fp-real01', JSON.stringify({ tool: 'tools/수요스캔/뜨는원본.js', dir: 진짜고아, pid: 1 }));

  assert.equal(뜨는.고아치우기(뿌리), 1);
  for (const d of [복사본, 옛글표, 남의도구]) assert.equal(fs.readFileSync(path.join(d, '중요.txt'), 'utf8'), '지우면 안 됨', d);
  assert.equal(fs.existsSync(진짜고아), false, '표의 자리가 지금 폴더와 같은 진짜 고아만 지운다');
});

test('제외채널 · 제외어(12-07) — 어린이 만화 · 동요 편은 후보에서 빠지고, 제외가 없는 갈래는 예전과 같다', async () => {
  const 폴더 = 임시();
  const 제목들 = ['Baby Shark Dance | Kids Songs', 'learn korean fast', 'Sheriff Labrador ep 3', '한국어 발음'];
  let n = 0;
  const api = {
    셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
    async 부르기() { this.셈.호출 += 1; n += 1; return { 상태: '됨', 몸: { items: [{ id: { videoId: vid('t', n) } }] } }; },
    async 영상들(ids) {
      this.셈.호출 += 1;
      return { 상태: '됨', 상세: new Map(ids.map(id => [id, id.startsWith('t')
        ? { id, 조회: 100000, 좋아요: 5000, 댓글수: 10, 길이: 30, 날짜: '2026-11-01', 채널id: 'UC' + id, 채널이름: Number(id.slice(1)) === 3 ? 'Sheriff Labrador - Kids Cartoon' : '채널', 제목: 제목들[Number(id.slice(1)) - 1] }
        : { id, 조회: 1000, 좋아요: 10, 댓글수: 0, 길이: 30, 날짜: '2026-10-20', 채널id: 'UCx', 채널이름: '채널', 제목: '평소' }])) };
    },
    async 채널들(ids) { this.셈.호출 += 1; return new Map(ids.map(id => [id, { 구독: 1000 }])); },
    async 쇼츠목록() { this.셈.호출 += 1; return { 상태: '됨', ids: Array.from({ length: 6 }, (_, i) => vid('b', i + 1)) }; },
  };
  const 설정 = { 회차당: 4, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: {
    'LAB 영어': { 몫: 2, 지역: null, 언어: 'en', 최소: 3000, 어: ['a', 'b'], 제외채널: ['sherifflabrador', 'babyshark'], 제외어: ['kids songs'] },
    '한국': { 몫: 2, 어: ['c', 'd'] },
  } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  const 남은 = r.튄.map(p => p.제목).sort();
  assert.ok(!남은.includes('Baby Shark Dance | Kids Songs'), '제외어 · 제외채널(babyshark)');
  assert.ok(!남은.includes('Sheriff Labrador ep 3'), 'LAB 영어 갈래의 셰리프 편(채널 이름)은 빠진다');
  assert.deepEqual(남은, ['learn korean fast', '한국어 발음'].sort(), '제외가 없는 한국 갈래 편은 그대로');
  assert.equal(r.제외, 2);
  assert.equal(뜨는.갈래칸({ 어: ['x'] }).제외, null, '제외 키가 없으면 null');
  assert.deepEqual(Object.keys(뜨는.검색차례({ g: { 어: ['x'] } }, 1)[0]).sort(), ['q', '갈래', '언어', '지역', '최소'].sort(), '검색 차례 모양도 예전과 같다');
});

test('하루 두 회차(12-07 교차 검수 GA7) — 실제 설정 · 최악 크기 가짜 API로 두 회차 모두 몽골 세 검색까지 16번을 끝까지 돌고, 하루 몫을 넘지 않는다', async () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  const 설정 = { ...실제, 누적: [], 갈래: Object.fromEntries(Object.entries(실제.갈래).map(([g, v]) => [g, { ...v, 누적: [] }])) };
  // 검색마다 50편 · 편마다 다른 채널(최악 — 채널이 평소채널상한을 넘는다), 채널마다 쇼츠 30편
  const 최악api = () => {
    let n = 0;
    return {
      셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
      async 부르기() { this.셈.호출 += 1; return { 상태: '됨', 몸: { items: Array.from({ length: 50 }, () => ({ id: { videoId: vid('w', ++n) } })) } }; },
      async 영상들(ids) {
        this.셈.호출 += Math.ceil(ids.length / 50);
        return { 상태: '됨', 상세: new Map(ids.map((id, i) => [id, { id, 조회: 200000 + i, 좋아요: 9000, 댓글수: 1, 길이: 30, 날짜: '2026-11-01', 채널id: 'UC' + id.padEnd(22, 'x'), 채널이름: '가', 제목: '합성' }])) };
      },
      async 채널들(ids) { this.셈.호출 += Math.ceil(ids.length / 50); return new Map(ids.map(id => [id, { 구독: 1000, 핸들: '@ok' }])); },
      async 쇼츠목록(채널id) { this.셈.호출 += 1; return { 상태: '됨', ids: Array.from({ length: 30 }, (_, i) => vid('s' + 채널id.slice(3, 6), i)) }; },
    };
  };
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 오전 = Date.parse('2026-11-02T07:30:00-08:00'); // 같은 태평양 날짜의 두 회차
  const 오후 = Date.parse('2026-11-02T19:30:00-08:00');
  const 하나 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 최악api(), 설정, 장부, 지금: () => 오전 });
  const 둘 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 최악api(), 설정, 장부, 지금: () => 오후 });
  for (const r of [하나, 둘]) {
    assert.equal(r.검색.length, 실제.회차당, '회차 검색을 끝까지 돈다');
    assert.equal(r.검색.filter(c => c.갈래 === 'LAB 몽골').length, 3, '몽골 세 검색');
    assert.ok(!r.못잼.some(s => /하루 몫/.test(s)));
    assert.ok(r.api.단위 <= 뜨는.회차최악(실제).합, `회차 단위 ${r.api.단위} ≤ 최악 ${뜨는.회차최악(실제).합}`);
  }
  const 날 = 뜨는.태평양날짜(오전);
  assert.equal(뜨는.태평양날짜(오후), 날);
  assert.ok(JSON.parse(fs.readFileSync(장부, 'utf8'))[날] <= 실제.하루몫, '두 회차 합이 하루 몫 안');
});

test('검색어 돌림(12-07 교차 검수 GA8) — 몽골 몫 3이어도 회차마다 시작 자리를 옮겨 실사 교육어까지 모든 검색어가 돈다', () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  const 몽골 = 실제.갈래['LAB 몽골'];
  assert.ok(몽골.돌림 === true && 몽골.어.length > 몽골.몫);
  const 몽골어 = 회차 => 뜨는.검색차례(실제.갈래, 실제.회차당, 실제, 회차).filter(c => c.갈래 === 'LAB 몽골').map(c => c.q);
  // 하루 두 회차(오전 · 오후)면 나흘, 하루 한 회차(늘 같은 반나절)여도 나흘 안에 모두
  const 시작 = 뜨는.회차번호(Date.parse('2026-12-07T07:30:00+09:00'));
  assert.equal(뜨는.회차번호(Date.parse('2026-12-07T19:30:00+09:00')), 시작 + 1, '같은 날 오전 · 오후는 다른 회차');
  for (const 회차들 of [[0, 1, 2, 3, 4, 5, 6, 7].map(i => 시작 + i), [0, 2, 4, 6].map(i => 시작 + i), [1, 3, 5, 7].map(i => 시작 + i)]) {
    const 돈 = new Set(회차들.flatMap(몽골어));
    assert.deepEqual([...돈].sort(), [...몽골.어].sort(), `회차 ${회차들.join(',')}`);
  }
  for (let k = 시작; k < 시작 + 8; k += 1) assert.equal(new Set(몽골어(k)).size, 3, '회차마다 서로 다른 셋');
  assert.ok([시작, 시작 + 1, 시작 + 2, 시작 + 3].some(k => 몽골어(k).includes('солонгос хэл сонирхолтой')));
  assert.ok([시작, 시작 + 1, 시작 + 2, 시작 + 3].some(k => 몽골어(k).includes('one korean word')));
  // 돌림이 없는 갈래는 늘 앞에서부터 — 한국 갈래 순서(튄 편 많이 낸 순)를 그대로 둔다
  for (const k of [시작, 시작 + 1, 시작 + 5]) assert.deepEqual(뜨는.검색차례(실제.갈래, 실제.회차당, 실제, k).filter(c => c.갈래 === 'AI 활용').map(c => c.q), 실제.갈래['AI 활용'].어.slice(0, 3));
  assert.deepEqual(몽골어(0), 몽골.어.slice(0, 3), '회차 0은 앞에서부터');
});

/** 같은 편이 여러 갈래 · 핸들로 갈리는 가짜 API — 검색어마다 정해 둔 편을 돌려준다 */
function 갈래api(검색결과, 상세들, 핸들들 = {}) {
  return {
    셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
    async 부르기(자원, 값) { this.셈.호출 += 1; return { 상태: '됨', 몸: { items: (검색결과[값.q] || []).map(v => ({ id: { videoId: v } })) } }; },
    async 영상들(ids) {
      this.셈.호출 += 1;
      return { 상태: '됨', 상세: new Map(ids.map(id => [id, 상세들[id] || { id, 조회: 1000, 좋아요: 10, 댓글수: 0, 길이: 30, 날짜: '2026-10-20', 채널id: 'UCbase', 채널이름: '평소', 제목: '평소' }])) };
    },
    async 채널들(ids) { this.셈.호출 += 1; return new Map(ids.map(id => [id, { 구독: 1000, 핸들: 핸들들[id] || null }])); },
    async 쇼츠목록() { this.셈.호출 += 1; return { 상태: '됨', ids: Array.from({ length: 6 }, (_, i) => vid('b', i + 1)) }; },
  };
}
const 편 = (id, 채널id, 조회, 제목, 채널이름 = '채널') => ({ id, 조회, 좋아요: 조회 / 20, 댓글수: 1, 길이: 30, 날짜: '2026-11-01', 채널id, 채널이름, 제목 });

test('채널 핸들 제외(12-07 교차 검수 GA5) — videos.list에는 핸들이 없어도 channels.list의 실제 핸들(@pinkfong)로 제외를 다시 본다', async () => {
  const 폴더 = 임시();
  const P = vid('p', 1), K = vid('k', 1);
  const api = 갈래api({ a: [P, K] }, { [P]: 편(P, 'UCpink', 100000, '아기 노래'), [K]: 편(K, 'UCkeep', 100000, 'learn korean fast') }, { UCpink: '@Pinkfong', UCkeep: '@keepkorean' });
  const 불린채널 = [];
  const 쇼츠목록 = api.쇼츠목록;
  api.쇼츠목록 = async function (채널id) { 불린채널.push(채널id); return 쇼츠목록.call(this); };
  const 설정 = { 회차당: 1, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: { 'LAB 영어': { 몫: 1, 지역: null, 언어: 'en', 최소: 3000, 어: ['a'], 제외채널: ['pinkfong'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  assert.deepEqual(r.튄.map(p => p.id), [K]);
  assert.equal(r.제외, 1);
  assert.ok(!불린채널.includes('UCpink'), '핸들로 걸린 채널은 평소를 재지 않는다(단위 아낌)');
  assert.equal(r.튄[0].핸들, '@keepkorean', '실제 핸들을 붙인다');
});

test('여러 갈래에서 온 같은 편(12-07 교차 검수 GA6) — 한 갈래의 제외어 · 최소 조회가 다른 갈래의 정당한 편을 막지 않는다', async () => {
  const 폴더 = 임시();
  const X = vid('x', 1), Y = vid('y', 1), Z = vid('z', 1);
  // X: 「learning fun」 — LAB 영어 제외어에 걸리지만 제외가 없는 한국 갈래에선 정당
  // Y: 조회 4,000 — 한국 갈래 최소 5,000엔 못 미치지만 LAB 영어 최소 3,000은 넘는다
  // Z: 두 갈래 모두에서 못 통과(LAB은 제외어, 한국은 최소 조회) — 빠진다
  const api = 갈래api({ en: [X, Y, Z], ko: [X, Y, Z] }, {
    [X]: 편(X, 'UCx', 100000, 'Learning Fun 한국어'),
    [Y]: 편(Y, 'UCy', 4000, 'korean slang'),
    [Z]: 편(Z, 'UCz', 4000, 'learning fun song'),
  });
  const 설정 = { 회차당: 2, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: {
    'LAB 영어': { 몫: 1, 지역: null, 언어: 'en', 최소: 3000, 어: ['en'], 제외어: ['learning fun'] },
    '한국': { 몫: 1, 어: ['ko'] },
  } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  const 출처 = Object.fromEntries(r.튄.map(p => [p.id, p.출처]));
  assert.deepEqual(Object.keys(출처).sort(), [X, Y].sort());
  assert.equal(출처[X], '검색 한국 「ko」', '제외어에 안 걸린 갈래로 싣는다');
  assert.equal(출처[Y], '검색 LAB 영어 「en」', '최소 조회를 넘은 갈래로 싣는다');
  assert.equal(r.제외, 1, 'Z — 최소 조회를 넘은 갈래가 제외어로만 막혔다');
});

// ── 12-07 교차 검수 4절(GB4 · GB5 · CB1 · GB15 · CB3 · GB16 · CB4) ──

/** 모든 부르기를 세는 가짜 API — 검색은 없고, 누적 편 · 채널 · 쇼츠 목록만 */
function 셈api(상세들 = {}) {
  const 불림 = [];
  return {
    불림,
    셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
    async 부르기(자원, 값) { this.셈.호출 += 1; 불림.push(['search', 값.q]); return { 상태: '됨', 몸: { items: [] } }; },
    async 영상들(ids) {
      this.셈.호출 += Math.ceil(ids.length / 50);
      불림.push(['videos', ids.length]);
      return { 상태: '됨', 상세: new Map(ids.map(id => [id, 상세들[id] || { id, 조회: 1000, 좋아요: 10, 댓글수: 0, 길이: 30, 날짜: '2026-10-20', 채널id: 'UCbase', 채널이름: '평소', 제목: '평소' }])) };
    },
    async 채널들(ids) { this.셈.호출 += Math.ceil(ids.length / 50); 불림.push(['channels', [...ids]]); return new Map(ids.map(id => [id, { 구독: 1000, 핸들: `@${id.toLowerCase()}` }])); },
    async 쇼츠목록(채널id) { this.셈.호출 += 1; 불림.push(['playlistItems', 채널id]); return { 상태: '됨', ids: Array.from({ length: 6 }, (_, i) => vid('b', i + 1)) }; },
  };
}

/** 누적 폴더 — lab-en 누적에 최근 튄 편 셋(채널 셋) */
function 누적폴더만들기(폴더) {
  const 누적 = path.join(폴더, '누적');
  fs.mkdirSync(누적, { recursive: true });
  const 튄편 = Object.fromEntries([1, 2, 3].map(i => [vid('n', i), { 곳: '유튜브', 채널: `UCn${i}`, 날짜: '2026-10-30', 조회: 90000 }]));
  fs.writeFileSync(path.join(누적, '수요_lab-en.json'), JSON.stringify({ 튄편 }));
  return { 누적, ids: Object.keys(튄편) };
}

test('하루 몫(교차 검수 GB4) — 이미 3,800단위를 쓴 날은 누적 후보가 있어도 영상 · 채널 · 쇼츠 목록을 하나도 부르지 않는다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 오늘 = 뜨는.태평양날짜(서울정오);
  fs.writeFileSync(장부, JSON.stringify({ [오늘]: 3800 }));
  const { 누적, ids } = 누적폴더만들기(폴더);
  const 상세들 = Object.fromEntries(ids.map((id, i) => [id, 편(id, `UCn${i + 1}`, 90000, 'learn korean')]));
  const api = 셈api(상세들);
  const 설정 = { 회차당: 2, 하루몫: 3800, 검색뒤여유: 290, 누적: [], 갈래: { 'LAB 영어': { 몫: 2, 지역: null, 언어: 'en', 최소: 3000, 누적: ['lab-en'], 어: ['a', 'b'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부, 누적폴더: 누적, 지금: () => 서울정오 });
  assert.equal(api.셈.호출, 0, `부른 것: ${JSON.stringify(api.불림)}`);
  assert.deepEqual(api.불림, []);
  assert.equal(r.api.단위, 0);
  assert.equal(JSON.parse(fs.readFileSync(장부, 'utf8'))[오늘], 3800, '몫 넘침 0');
  assert.ok(r.못잼.some(s => /하루 몫 3800단위/.test(s) && /후보 3편 가운데 0편/.test(s)));

  // 몫이 5단위 남은 날 — 영상 묶음 1 · 채널 1 · 쇼츠 목록과 숫자 2까지만 부르고 하루몫을 넘지 않는다
  fs.writeFileSync(장부, JSON.stringify({ [오늘]: 3795 }));
  const 둘 = 셈api(상세들);
  const r2 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 둘, 설정, 장부, 누적폴더: 누적, 지금: () => 서울정오 });
  assert.ok(JSON.parse(fs.readFileSync(장부, 'utf8'))[오늘] <= 3800, `하루몫 안: ${r2.api.단위}`);
  assert.ok(!둘.불림.some(([k]) => k === 'search'), '검색은 하지 않는다');
  assert.deepEqual(둘.불림.filter(([k]) => k === 'channels').map(([, v]) => v.length), [1], '쇼츠 몫(채널마다 2)을 남기고 채널 한 곳만');
  assert.equal(둘.불림.filter(([k]) => k === 'playlistItems').length, 1);
});

test('단위 장부 잠금(교차 검수 GB5) — 같은 장부의 두 회차가 함께 돌면 하나씩 돌아 하루 몫을 겹쳐 쓰지 않는다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 설정 = { 회차당: 3, 하루몫: 250, 검색뒤여유: 0, 누적: [], 갈래: { 'AI 활용': { 어: ['가', '나', '다'] } } };
  let 열기;
  const 문 = new Promise(r => { 열기 = r; });
  let 첫부름 = null;
  const 닿음 = new Promise(r => { 첫부름 = r; });
  const A = 가짜api();
  const 원래 = A.api.부르기;
  A.api.부르기 = async function (...a) { 첫부름(); await 문; return 원래.apply(this, a); };
  const B = 가짜api();
  const 가 = 뜨는.돌리기(뜨는.인자(['--출력', path.join(폴더, 'a')]), { api: A.api, 설정, 장부, 지금: () => 서울정오, 잠금간격ms: 5 });
  await 닿음; // A가 장부를 잠그고 첫 검색에 들어갔다
  const 나 = 뜨는.돌리기(뜨는.인자(['--출력', path.join(폴더, 'b')]), { api: B.api, 설정, 장부, 지금: () => 서울정오, 잠금간격ms: 5 });
  // 기다림이 짧은 셋째 회차는 잠금을 못 얻고 분명히 멈춘다
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', path.join(폴더, 'c')]), { api: 가짜api().api, 설정, 장부, 지금: () => 서울정오, 잠금기다림ms: 30, 잠금간격ms: 5 }), /단위 장부\(단위\.json\)를 쥐고 있다/);
  await new Promise(r => setTimeout(r, 40));
  assert.equal(B.api.셈.호출, 0, 'A가 장부를 적기 전에는 B가 아무것도 부르지 않는다');
  열기();
  const [ra, rb] = await Promise.all([가, 나]);
  assert.equal(ra.검색.length, 2, 'A: 100 + 100 ≤ 250, 셋째는 넘는다');
  assert.equal(rb.검색.length, 0, 'B는 A가 적은 단위를 읽고 검색하지 않는다');
  const 오늘 = 뜨는.태평양날짜(서울정오);
  const 합 = JSON.parse(fs.readFileSync(장부, 'utf8'))[오늘];
  assert.equal(합, ra.api.단위 + rb.api.단위);
  assert.ok(합 <= 설정.하루몫, `두 회차 합 ${합} ≤ 하루몫 ${설정.하루몫}`);
  // 끝나면 잠금이 풀려 다음 회차가 바로 잠근다
  const 손 = await 뜨는.장부잠그기(장부, { 기다림ms: 0 });
  손.풀기();
});

test('평소채널상한 자르기(교차 검수 CB1 · GB15) — 갈래마다 돌아가며 고르고, 핸들 제외로 빠진 자리는 다음 채널로 메운다', async () => {
  const 폴더 = 임시();
  const 편들 = {};
  const 검색결과 = { ko: [], en: [], mn: [] };
  const 넣기 = (q, id, 채널id, 조회, 제목) => { 편들[id] = 편(id, 채널id, 조회, 제목); 검색결과[q].push(id); };
  [1, 2, 3, 4].forEach(i => 넣기('ko', vid('k', i), `UCk${i}`, 2000000 - i * 1000, `한국 큰 채널 ${i}`));
  넣기('en', vid('p', 1), 'UCpink', 500000, 'fun song'); // 이름 · 제목으로는 안 걸리고 핸들(@pinkfong)로만 걸린다
  넣기('en', vid('e', 1), 'UCe1', 50000, 'learn korean');
  넣기('en', vid('e', 2), 'UCe2', 40000, 'korean slang');
  넣기('en', vid('x', 1), 'UCx1', 90000, 'Baby Shark Dance'); // 제목 제외 — 자르기 전에 빠져 자리를 차지하지 않는다
  넣기('mn', vid('m', 1), 'UCm1', 10000, 'солонгос хэл');
  const api = 갈래api(검색결과, 편들, { UCpink: '@pinkfong' });
  const 채널부름 = [];
  const 쇼츠부름 = [];
  const 채널들 = api.채널들;
  api.채널들 = async function (ids) { 채널부름.push([...ids]); return 채널들.call(this, ids); };
  const 쇼츠목록 = api.쇼츠목록;
  api.쇼츠목록 = async function (채널id) { 쇼츠부름.push(채널id); return 쇼츠목록.call(this); };
  const 설정 = { 회차당: 3, 하루몫: 3800, 검색뒤여유: 300, 평소채널상한: 4, 누적: [], 갈래: {
    '한국': { 몫: 1, 어: ['ko'] },
    'LAB 영어': { 몫: 1, 지역: null, 언어: 'en', 최소: 3000, 어: ['en'], 제외채널: ['pinkfong'], 제외어: ['baby shark'] },
    'LAB 몽골': { 몫: 1, 지역: null, 언어: 'mn', 최소: 1000, 어: ['mn'] },
  } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 });
  // 돌림 차례: 한국 1 · 영어 1(pink) · 몽골 1 · 한국 2 · 영어 2(e1) … — 예전(조회 한 줄)이면 한국 네 곳이 다 차지했다
  assert.deepEqual(채널부름, [['UCk1', 'UCpink', 'UCm1', 'UCk2'], ['UCe1']], '핸들 제외로 빠진 한 자리를 다음 차례(UCe1)로 메운다');
  assert.deepEqual(쇼츠부름.sort(), ['UCe1', 'UCk1', 'UCk2', 'UCm1'], '핸들로 걸린 채널은 평소를 재지 않는다');
  const 튄채널 = r.튄.map(p => p.채널id).sort();
  assert.deepEqual(튄채널, ['UCe1', 'UCk1', 'UCk2', 'UCm1']);
  assert.equal(r.제외, 2, '제목(Baby Shark) 하나 · 핸들(@pinkfong) 하나');
  assert.ok(r.못잼.some(s => /갈래마다 돌아가며 4곳만 평소를 잼/.test(s) && /핸들 제외 1곳 뒤 보충/.test(s)));
  assert.deepEqual(뜨는.돌림차례([['a', 'b', 'c'], ['d', 'a'], ['e']]), ['a', 'd', 'e', 'b', 'c'], '이미 나온 채널은 건너뛴다');
});

test('제외 설정 오류(교차 검수 CB3) — 갈래 「제외채널」 · 「제외어」 꼴이 틀리면 버리지 않고 갈래 이름과 함께 던진다(API를 부르기 전에)', async () => {
  const 폴더 = 임시();
  const { api, 검색들 } = 가짜api();
  const 설정 = { 회차당: 2, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: {
    'LAB 영어': { 몫: 1, 어: ['a'], 제외채널: 'cocomelon', 제외어: ['ab', 'kids songs'] },
    '한국': { 몫: 1, 어: ['b'] },
  } };
  assert.deepEqual(뜨는.설정오류(설정).length, 2);
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 지금: () => 서울정오 }),
    e => /뜨는원본 설정 오류/.test(e.message) && /갈래 「LAB 영어」 제외채널는 글자 목록/.test(e.message) && /갈래 「LAB 영어」 제외어\[0\] 「ab」/.test(e.message));
  assert.equal(검색들.length, 0);
  assert.throws(() => 뜨는.갈래칸({ 어: ['x'], 제외어: ['ab'] }, {}, '시험'), /갈래 「시험」 제외어\[0\]/);
  assert.deepEqual(뜨는.설정오류(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'))), [], '실제 설정은 깨끗하다');
});

test('실제 설정 제외어(교차 검수 GB16 · CB4 · CB5) — 「learning fun」 같은 모호한 말이 없고, 낱말 경계로 견줘 정당한 학습 편은 남는다 · 예산까닭이 몫과 맞는다', () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  const 판정 = require('../tools/수요스캔/수요판정.js');
  for (const g of ['LAB 영어', 'LAB 몽골']) {
    assert.ok(!실제.갈래[g].제외어.includes('learning fun'), `${g} — learning fun 없음`);
    const 제외 = 뜨는.갈래칸(실제.갈래[g], 실제, g).제외;
    assert.equal(판정.노이즈인가(제외, { 채널이름: 'Korean at Work', 제목: 'Learning Functional Korean for Work' }), null);
    assert.equal(판정.노이즈인가(제외, { 채널이름: 'Hayan Lee', 제목: 'Kids Song?? No — real Korean' }), null);
    assert.ok(판정.노이즈인가(제외, { 채널이름: 'Kids TV', 제목: 'Wheels on the bus | Nursery-Rhymes & Kids Songs' }));
    assert.ok(판정.노이즈인가(제외, { 핸들: '@CoComelon' }));
  }
  assert.equal(실제.하루몫, 3800);
  assert.match(실제.예산까닭, /OAuth/);
  assert.match(실제.예산까닭, /lab-youtube/);
  assert.match(실제.예산까닭, /10,000/);
  assert.match(실제.예산까닭, /하루몫 3,800/);
  assert.match(실제.예산까닭, new RegExp(`회차 ${뜨는.회차최악(실제).합.toLocaleString('en-US')}`), '예산까닭의 회차 최악이 회차최악과 같다');
  assert.ok(!/하루몫 3,500은/.test(실제.몫까닭), '옛 3,500 까닭을 지금 까닭처럼 적지 않는다');
});

// ── 12-07 v2 확인 검수(GC9 · GC11 · GC12 · GC13 · GC14 · GC21 · GB10) ──

test('단위 장부 망가짐(12-07 v2 확인 검수 GC11) — 없을 때만 빈 장부, 깨졌으면 원본을 .corrupt-<때>로 떠 두고 API를 부르기 전에 멈추며 0으로 덮지 않는다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  assert.deepEqual(뜨는.장부읽기(장부), {}, '파일이 없으면 빈 장부');
  const 깨진글 = '{"2026-11-02": 3500,';
  fs.writeFileSync(장부, 깨진글);
  const { api, 검색들 } = 가짜api();
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정: 설정(), 장부, 지금: () => 서울정오 }), /단위 장부\(단위\.json\)를 못 읽음/);
  assert.equal(검색들.length, 0, 'API를 하나도 부르지 않는다');
  assert.equal(api.셈.호출, 0);
  assert.equal(fs.readFileSync(장부, 'utf8'), 깨진글, '원본을 0으로 덮지 않는다');
  const 떠둔 = fs.readdirSync(폴더).filter(f => f.startsWith('단위.json.corrupt-'));
  assert.equal(떠둔.length, 1);
  assert.equal(fs.readFileSync(path.join(폴더, 떠둔[0]), 'utf8'), 깨진글);
  assert.throws(() => 뜨는.장부쓰기(장부, '2026-11-02', 5), /못 읽음/, '장부쓰기도 깨진 장부를 덮지 않는다');
  assert.equal(fs.readFileSync(장부, 'utf8'), 깨진글);
  // 배열 · null도 장부가 아니다
  fs.writeFileSync(장부, '[]');
  assert.throws(() => 뜨는.장부읽기(장부), /객체가 아님/);
  // 장부쓰기는 임시 파일 → rename — 끝나면 임시 파일이 남지 않는다
  fs.rmSync(장부);
  assert.deepEqual(뜨는.장부쓰기(장부, '2026-11-02', 7), { '2026-11-02': 7 });
  assert.deepEqual(fs.readdirSync(폴더).filter(f => f.endsWith('.tmp')), []);
});

test('태평양 날짜는 잠금 뒤에(12-07 v2 확인 검수 GC13) — 자정 무렵 잠금을 기다린 회차는 잠금을 얻은 때의 날짜 칸에 적는다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 어제밤 = Date.parse('2026-11-01T23:59:50-08:00');
  const 오늘새벽 = Date.parse('2026-11-02T00:00:10-08:00');
  const 손 = await 뜨는.장부잠그기(장부, { 기다림ms: 0 });
  let 풀림 = false;
  const 달리기 = 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 가짜api().api, 설정: 설정(), 장부, 지금: () => (풀림 ? 오늘새벽 : 어제밤), 잠금간격ms: 5 });
  await new Promise(r => setTimeout(r, 30));
  풀림 = true;
  손.풀기();
  const r = await 달리기;
  const 칸 = JSON.parse(fs.readFileSync(장부, 'utf8'));
  assert.deepEqual(Object.keys(칸), [뜨는.태평양날짜(오늘새벽)]);
  assert.equal(칸[뜨는.태평양날짜(오늘새벽)], r.api.단위);
});

test('API가 던져도 쓴 단위는 남는다(12-07 v2 확인 검수 GC14) — 검색 뒤 채널 부르기에서 던지면 finally가 이미 쓴 단위를 장부에 적고 원래 오류를 그대로 던진다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const { api } = 가짜api();
  api.쇼츠목록 = async () => ({ 상태: '됨', ids: Array.from({ length: 6 }, (_, i) => vid('b', i + 1)) });
  api.채널들 = async function () { this.셈.호출 += 1; throw new Error('네트워크 끊김 흉내'); };
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정: 설정(), 장부, 지금: () => 서울정오 }), /네트워크 끊김 흉내/);
  const 칸 = JSON.parse(fs.readFileSync(장부, 'utf8'));
  // 검색 6번(600) + videos.list 1 + 던진 channels.list 1
  assert.equal(칸[뜨는.태평양날짜(서울정오)], 6 * 100 + (api.셈.호출 - 6));
  assert.ok(칸[뜨는.태평양날짜(서울정오)] > 600);
  // 하나도 안 부르고 던지면(0단위) 장부를 만들지 않는다
  const 빈폴더 = 임시();
  const 둘 = 가짜api().api;
  둘.부르기 = async () => { throw new Error('첫 부르기부터 던짐'); };
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 빈폴더]), { api: 둘, 설정: 설정(), 장부: path.join(빈폴더, '단위.json'), 지금: () => 서울정오 }), /첫 부르기부터/);
  // 검색번은 셌지만 실제 부르기 셈은 0 — 가중 단위(100)는 남는다(하루몫을 넉넉히 센다)
  assert.ok(fs.existsSync(path.join(빈폴더, '단위.json')));
});

test('결과 저장(12-07 v2 확인 검수 GC9 · GC12) — 출력 잠금 안에서 더 늦게 시작한 회차의 결과를 덮지 않고, JSON에 실행시작시각 · search.list 번 · 일반 조회 단위를 따로 둔다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 늦은 = Date.parse('2026-11-02T13:00:00+09:00');
  const 이른 = Date.parse('2026-11-02T12:00:00+09:00');
  const 가 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 가짜api().api, 설정: 설정(), 장부, 지금: () => 늦은 });
  assert.equal(가.저장, true);
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8'));
  assert.equal(결과.실행시작시각, new Date(늦은).toISOString());
  assert.equal(결과.api.검색호출수, 6);
  assert.equal(결과.api.일반조회단위, 결과.api.호출 - 6);
  assert.equal(결과.api.단위, 6 * 100 + 결과.api.일반조회단위, '가중 예산은 예전 칸 그대로');
  const md = fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8');
  assert.match(md, new RegExp(`search\\.list 6번 · 일반 조회 ${결과.api.일반조회단위}단위\\) · 내부 가중 예산 약 ${결과.api.단위}단위`));
  // 먼저 시작했지만 늦게 끝난 회차 — 덮지 않는다(JSON · MD 둘 다)
  const 나 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 가짜api().api, 설정: 설정(), 장부, 지금: () => 이른 });
  assert.equal(나.저장, false);
  assert.ok(나.못잼.some(s => /더 늦게 시작한 회차/.test(s)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8')).실행시작시각, new Date(늦은).toISOString());
  assert.equal(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), md);
  // 출력 잠금을 다른 회차가 쥐고 있으면 기다리다 멈춘다 — 그래도 API 단위는 이미 장부에 있다
  const 앞장부 = JSON.parse(fs.readFileSync(장부, 'utf8'))[뜨는.태평양날짜(늦은)];
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 손 = OS잠금(path.join(폴더, '뜨는원본.lock.sqlite'), { 기다림ms: 0 });
  assert.ok(!손.busy);
  try {
    const 다 = 가짜api().api;
    await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 다, 설정: 설정(), 장부, 지금: () => 늦은 + 60e3, 결과잠금기다림ms: 30, 잠금간격ms: 5 }), /결과\(뜨는원본\)를 쓰고 있다/);
    assert.equal(JSON.parse(fs.readFileSync(장부, 'utf8'))[뜨는.태평양날짜(늦은)], 앞장부 + 6 * 100 + (다.셈.호출 - 6), '단위는 결과 저장 전에 적었다');
  } finally {
    손.풀기();
  }
  // 더 늦게 시작한 회차는 덮는다 — 임시 파일은 남지 않는다
  const 라 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 가짜api().api, 설정: 설정(), 장부, 지금: () => 늦은 + 120e3 });
  assert.equal(라.저장, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8')).실행시작시각, new Date(늦은 + 120e3).toISOString());
  assert.deepEqual(fs.readdirSync(폴더).filter(f => f.endsWith('.tmp')), []);
});

test('누적 편 갈래(12-07 v2 확인 검수 GC21 · CC8) — 스캔 장부의 시드 갈래(오팔린실사)를 출처 · 갈래로 넘겨 표에서 가른다', async () => {
  const A = vid('a', 1), B = vid('a', 2);
  const 나옴 = 뜨는.누적편({ 'lab-mn': { 튄편: { [A]: { 곳: '유튜브', 날짜: '2026-10-30', 갈래: '오팔린실사' }, [B]: { 곳: '유튜브', 날짜: '2026-10-30' } } } }, '2026-10-20');
  const 칸 = Object.fromEntries(나옴.map(x => [x.id, x]));
  assert.deepEqual(칸[A], { id: A, 출처: '스캔 누적 lab-mn · 오팔린실사', 날짜: '2026-10-30', 브랜드: 'lab-mn', 갈래: '오팔린실사' });
  assert.deepEqual(칸[B], { id: B, 출처: '스캔 누적 lab-mn', 날짜: '2026-10-30', 브랜드: 'lab-mn' }, '갈래가 없으면 출처가 예전과 같다');

  const 폴더 = 임시();
  const 누적 = path.join(폴더, '누적');
  fs.mkdirSync(누적);
  fs.writeFileSync(path.join(누적, '수요_lab-mn.json'), JSON.stringify({ 튄편: { [A]: { 곳: '유튜브', 채널: 'UCa1', 날짜: '2026-10-30', 갈래: '오팔린실사' }, [B]: { 곳: '유튜브', 채널: 'UCa2', 날짜: '2026-10-30' } } }));
  const api = 갈래api({}, { [A]: 편(A, 'UCa1', 90000, '실사 편'), [B]: 편(B, 'UCa2', 90000, '그냥 편') });
  const 설정 = { 회차당: 0, 하루몫: 3800, 검색뒤여유: 300, 누적: [], 갈래: { 'LAB 몽골': { 몫: 0, 지역: null, 언어: 'mn', 최소: 1000, 어: [], 누적: ['lab-mn'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 누적폴더: 누적, 지금: () => 서울정오 });
  const 출처 = Object.fromEntries(r.튄.map(p => [p.id, p.출처]));
  assert.equal(출처[A], '스캔 누적 lab-mn · 오팔린실사');
  assert.equal(출처[B], '스캔 누적 lab-mn');
  assert.match(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), /\| 스캔 누적 lab-mn · 오팔린실사 \|/);
});

test('최악 단위 실측(12-07 v2 확인 검수 GB10) — 채널마다 다른 쇼츠 · 누적 편 상한 · 핸들 제외 뒤 2차 보충까지 실제 부른 수가 회차최악과 같고, 둘째 회차 장부가 그만큼 는다', async () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  // 모든 갈래에 핸들 제외(@cocomelon)를 둬 channels.list가 알려 준 핸들로 첫 묶음 100곳이 빠지게 — 2차 보충 두 번이 다 돈다
  const 설정 = { ...실제, 누적: [], 갈래: Object.fromEntries(Object.entries(실제.갈래).map(([g, v]) => [g, { ...v, 제외채널: [...new Set([...(v.제외채널 || []), 'cocomelon'])] }])) };
  const 최악 = 뜨는.회차최악(실제);
  const 폴더 = 임시();
  const 누적 = path.join(폴더, '누적');
  fs.mkdirSync(누적);
  // 누적 편 — 두 브랜드 합이 누적편상한을 넘는다(편마다 다른 채널)
  const 누적칸 = (글자, 수) => ({ 튄편: Object.fromEntries(Array.from({ length: 수 }, (_, i) => [vid(글자, i + 1), { 곳: '유튜브', 채널: `UC${글자}${i}`, 날짜: '2026-10-30', 조회: 90000 }])) });
  fs.writeFileSync(path.join(누적, '수요_lab-en.json'), JSON.stringify(누적칸('n', 160)));
  fs.writeFileSync(path.join(누적, '수요_lab-mn.json'), JSON.stringify(누적칸('m', 120)));
  const 최악api = () => {
    let n = 0;
    let 쇼츠 = 0;
    let 채널부름 = 0;
    const 부름 = [];
    return {
      부름,
      셈: { 호출: 0, 실패: 0, 멈춤: false, 까닭: '' },
      async 부르기() { this.셈.호출 += 1; 부름.push(['search', 1]); return { 상태: '됨', 몸: { items: Array.from({ length: 50 }, () => ({ id: { videoId: vid('w', ++n) } })) } }; },
      async 영상들(ids) {
        const 단위 = Math.ceil(ids.length / 50);
        this.셈.호출 += 단위;
        부름.push(['videos', 단위]);
        return { 상태: '됨', 상세: new Map(ids.map((id, i) => [id, { id, 조회: 200000 + i, 좋아요: 9000, 댓글수: 1, 길이: 30, 날짜: '2026-11-01', 채널id: 'UC' + id.padEnd(22, 'x'), 채널이름: '가', 제목: '합성' }])) };
      },
      async 채널들(ids) {
        const 단위 = Math.ceil(ids.length / 50);
        this.셈.호출 += 단위;
        부름.push(['channels', 단위]);
        채널부름 += 1;
        const 첫 = 채널부름 === 1;
        return new Map(ids.map((id, i) => [id, { 구독: 1000, 핸들: 첫 && i < 100 ? '@cocomelon' : '@ok' }]));
      },
      // 채널마다 서로 다른 쇼츠 30편 — 어떤 편도 두 채널에 겹치지 않는다
      async 쇼츠목록() { this.셈.호출 += 1; 부름.push(['playlistItems', 1]); return { 상태: '됨', ids: Array.from({ length: 30 }, () => vid('s', ++쇼츠)) }; },
    };
  };
  const 장부 = path.join(폴더, '단위.json');
  const 오전 = Date.parse('2026-11-02T07:30:00-08:00');
  const 오후 = Date.parse('2026-11-02T19:30:00-08:00');
  const 날 = 뜨는.태평양날짜(오전);
  const 쓴 = [];
  for (const 때 of [오전, 오후]) {
    const 앞 = fs.existsSync(장부) ? JSON.parse(fs.readFileSync(장부, 'utf8'))[날] || 0 : 0;
    const api = 최악api();
    const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부, 누적폴더: 누적, 지금: () => 때 });
    const 셈 = k => api.부름.filter(([종류]) => 종류 === k).reduce((a, [, u]) => a + u, 0);
    assert.equal(셈('search'), 실제.회차당, '검색을 끝까지');
    assert.equal(셈('videos'), 최악.영상 + 실제.평소채널상한, `videos.list — 후보 ${최악.영상} + 채널마다 쇼츠 숫자`);
    assert.equal(셈('channels'), 최악.채널목록 + 최악.채널보충, 'channels.list — 첫 묶음 + 2차 보충 두 번');
    assert.equal(api.부름.filter(([종류]) => 종류 === 'channels').length, 1 + 최악.채널보충);
    assert.equal(셈('playlistItems'), 실제.평소채널상한, '평소채널상한을 다 채운다(제외로 빠진 100곳을 보충)');
    assert.equal(r.api.검색호출수, 실제.회차당);
    assert.equal(r.api.일반조회단위, 최악.일반조회단위, '실제 부른 일반 조회 단위 = 회차최악 「뒤」(최악 그대로)');
    assert.equal(r.api.단위, 최악.합, '가중 예산 = 회차최악 합');
    assert.ok(r.못잼.some(s => /누적 편 280편 — 최근 250편만/.test(s)));
    assert.ok(!r.못잼.some(s => /하루 몫/.test(s)), '두 회차 모두 몫 안에서 끝까지');
    const 뒤 = JSON.parse(fs.readFileSync(장부, 'utf8'))[날];
    assert.equal(뒤 - 앞, r.api.단위, '장부는 이번 회차 단위만큼 는다');
    쓴.push(뒤 - 앞);
  }
  assert.deepEqual(쓴, [최악.합, 최악.합], '둘째 회차도 최악 그대로 장부에 더한다');
  assert.ok(JSON.parse(fs.readFileSync(장부, 'utf8'))[날] <= 실제.하루몫, '두 회차 합이 하루몫 안');
});

// ── 12-07 검수(GD7 · GD8 · GD9 · GD10 · GD11) ──

test('같은 편 여러 출처(12-07 검수 GD7) — 검색과 누적(오팔린실사)에 함께 걸린 편은 통과한 출처 · 갈래를 모두 남겨 JSON · 표에 보인다', async () => {
  const A = vid('o', 1);
  const 폴더 = 임시();
  const 누적 = path.join(폴더, '누적');
  fs.mkdirSync(누적);
  fs.writeFileSync(path.join(누적, '수요_lab-mn.json'), JSON.stringify({ 튄편: { [A]: { 곳: '유튜브', 채널: 'UCo1', 날짜: '2026-10-30', 갈래: '오팔린실사' } } }));
  const api = 갈래api({ q: [A] }, { [A]: 편(A, 'UCo1', 90000, '실사 편') });
  const 설정 = { 회차당: 1, 하루몫: 3800, 검색뒤여유: 300, 누적: [], 갈래: { 'LAB 몽골': { 몫: 1, 지역: null, 언어: 'mn', 최소: 1000, 어: ['q'], 누적: ['lab-mn'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 누적폴더: 누적, 지금: () => 서울정오 });
  assert.equal(r.튄.length, 1);
  assert.deepEqual(r.튄[0].출처들, ['검색 LAB 몽골 「q」', '스캔 누적 lab-mn · 오팔린실사'], '첫 출처로 덮지 않는다');
  assert.deepEqual(r.튄[0].갈래들, ['LAB 몽골', '오팔린실사']);
  assert.equal(r.튄[0].출처, '검색 LAB 몽골 「q」 + 스캔 누적 lab-mn · 오팔린실사');
  const json = JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8'));
  assert.deepEqual(json.튄[0].갈래들, ['LAB 몽골', '오팔린실사']);
  assert.match(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), /\| 검색 LAB 몽골 「q」 \+ 스캔 누적 lab-mn · 오팔린실사 \|/);
});

/** 실제 API부르개 + 가짜 fetch — search.list 첫 요청은 401(토큰 새로 받기 뒤 다시 부른다), 그 뒤는 빈 결과 */
function 다시부르는api() {
  const 수집 = require('../tools/수요스캔/수요수집.js');
  const 요청 = [];
  const api = new 수집.API부르개({ 토큰: async () => 'synthetic-token', fetch기: async (url) => {
    요청.push(String(url));
    const 첫검색 = String(url).includes('/search?') && 요청.filter(u => u.includes('/search?')).length === 1;
    return 첫검색 ? { ok: false, status: 401, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ items: [] }) };
  } });
  return { api, 요청 };
}

test('검색 다시 부르기 단위(12-07 검수 GD8) — 401 뒤 다시 부른 search.list도 100단위로 세고, 다시 부르기 직전 하루 몫을 본다', async () => {
  const 설정 = { 회차당: 1, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: { '한국': { 몫: 1, 어: ['ko'] } } };
  // 몫이 넉넉하면 다시 부르고, 두 요청 모두 검색 가중(100)으로 센다
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 가 = 다시부르는api();
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api: 가.api, 설정, 장부, 지금: () => 서울정오 });
  assert.equal(가.요청.filter(u => u.includes('/search?')).length, 2);
  assert.equal(r.api.검색호출수, 2);
  assert.equal(r.api.단위, 2 * 100, '다시 부른 요청도 100단위');
  assert.equal(JSON.parse(fs.readFileSync(장부, 'utf8'))[뜨는.태평양날짜(서울정오)], 200);
  // 첫 요청은 몫 안이지만 다시 부르면 넘는 날 — 다시 부르지 않고 그친다(3,050 + 100 + 100 + 여유 300 > 3,500)
  const 폴더2 = 임시();
  const 장부2 = path.join(폴더2, '단위.json');
  fs.writeFileSync(장부2, JSON.stringify({ [뜨는.태평양날짜(서울정오)]: 3050 }));
  const 나 = 다시부르는api();
  const r2 = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더2]), { api: 나.api, 설정, 장부: 장부2, 지금: () => 서울정오 });
  assert.equal(나.요청.filter(u => u.includes('/search?')).length, 1, '다시 부르지 않는다');
  assert.ok(r2.못잼.some(s => /다시 부르기를 그침/.test(s)));
  assert.equal(r2.api.단위, 100);
  assert.equal(JSON.parse(fs.readFileSync(장부2, 'utf8'))[뜨는.태평양날짜(서울정오)], 3150, '하루 몫을 넘기지 않는다');
});

test('자정 넘김(12-07 검수 GD9) — 부르기 도중 태평양 날짜가 바뀌면 앞 날짜에 쓴 단위를 그 칸에 마감하고 새 날짜 몫으로 이어 센다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const 밤 = Date.parse('2026-11-01T23:59:50-08:00');
  const 새벽 = Date.parse('2026-11-02T00:00:10-08:00');
  fs.writeFileSync(장부, JSON.stringify({ '2026-11-01': 1000, '2026-11-02': 3500 }));
  let 넘음 = false;
  const api = 갈래api({ ko: [vid('m', 1)] }, { [vid('m', 1)]: 편(vid('m', 1), 'UCm1', 90000, '자정 편') });
  const 검색 = api.부르기;
  api.부르기 = async function (...a) { const r = await 검색.apply(this, a); 넘음 = true; return r; };
  const 영상부름 = [];
  const 영상 = api.영상들;
  api.영상들 = async function (ids) { 영상부름.push(ids); return 영상.call(this, ids); };
  const 설정 = { 회차당: 1, 하루몫: 3500, 검색뒤여유: 300, 누적: [], 갈래: { '한국': { 몫: 1, 어: ['ko'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부, 지금: () => (넘음 ? 새벽 : 밤) });
  const 칸 = JSON.parse(fs.readFileSync(장부, 'utf8'));
  assert.equal(칸['2026-11-01'], 1100, '검색 100단위는 앞 날짜 칸에 마감');
  assert.equal(칸['2026-11-02'], 3500, '새 날짜는 이미 몫을 다 써 더 부르지 않는다');
  assert.deepEqual(영상부름, [], '새 날짜 몫으로 따져 영상 숫자를 부르지 않는다');
  assert.ok(r.못잼.some(s => /태평양 2026-11-02 · 앞 회차 3500/.test(s)));
  assert.equal(r.api.태평양날짜, '2026-11-02');
  assert.deepEqual(r.api.앞날, [{ 태평양날짜: '2026-11-01', 단위: 100, 하루누적: 1100 }]);
  const json = JSON.parse(fs.readFileSync(path.join(폴더, '뜨는원본.json'), 'utf8'));
  assert.equal(json.api.하루누적, 3500);
  assert.match(fs.readFileSync(path.join(폴더, '뜨는원본.md'), 'utf8'), /자정 넘김 — 태평양 2026-11-01에 100단위 마감/);
});

test('장부 쓰기 실패(12-07 검수 GD10) — 마지막 장부쓰기가 던지면 적었다고 치지 않고 실패를 던지며 결과를 쓰지 않는다', async () => {
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  const { api } = 가짜api();
  const 검색 = api.부르기;
  // 회차 도중 장부가 깨진다 — 마지막 장부쓰기(장부읽기)가 던진다
  api.부르기 = async function (...a) { fs.writeFileSync(장부, JSON.stringify({ '2026-11-01': '오류' })); return 검색.apply(this, a); };
  await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정: 설정(), 장부, 지금: () => 서울정오 }), /단위 장부\(단위\.json\)를 못 읽음/);
  assert.ok(!fs.existsSync(path.join(폴더, '뜨는원본.json')), '장부를 못 쓰면 결과도 남기지 않는다');
  assert.equal(fs.readFileSync(장부, 'utf8'), JSON.stringify({ '2026-11-01': '오류' }), '깨진 장부를 덮지 않는다');
});

test('장부 칸 검사(12-07 검수 GD11) — 날짜 열쇠 · 0 이상 정수 값이 아니면 .corrupt-<때>로 떠 두고 API를 부르기 전에 멈춘다', async () => {
  for (const [이름, 글] of [
    ['글자 값', { '2026-11-01': '오류' }],
    ['음수', { '2026-11-01': -5 }],
    ['소수', { '2026-11-01': 1.5 }],
    ['null', { '2026-11-01': null }],
    ['날짜 아닌 열쇠', { 'x': 3 }],
    ['달이 13', { '2026-13-01': 3 }],
  ]) {
    const 폴더 = 임시();
    const 장부 = path.join(폴더, '단위.json');
    fs.writeFileSync(장부, JSON.stringify(글));
    assert.throws(() => 뜨는.장부읽기(장부), /못 읽음/, 이름);
    const { api, 검색들 } = 가짜api();
    await assert.rejects(뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정: 설정(), 장부, 지금: () => 서울정오 }), /못 읽음/, 이름);
    assert.equal(검색들.length, 0, `${이름} — API를 부르지 않는다`);
    assert.equal(fs.readFileSync(장부, 'utf8'), JSON.stringify(글), `${이름} — 덮지 않는다`);
    assert.ok(fs.readdirSync(폴더).some(f => f.startsWith('단위.json.corrupt-')), `${이름} — 원본을 떠 둔다`);
  }
  const 폴더 = 임시();
  const 장부 = path.join(폴더, '단위.json');
  fs.writeFileSync(장부, JSON.stringify({ '2026-11-01': 0, '2026-11-02': 3500 }));
  assert.deepEqual(뜨는.장부읽기(장부), { '2026-11-01': 0, '2026-11-02': 3500 }, '맞는 칸은 그대로');
});

test('12-09 교차 검수 GA7 — 누적 오팔린실사와 새 PULSE실사는 채널 순번 분산에서 같은 버킷으로 묶여 다른 갈래를 밀어내지 않는다', async () => {
  const A = vid('r', 1), B = vid('r', 2), C = vid('r', 3);
  const 폴더 = 임시();
  const 누적 = path.join(폴더, '누적');
  fs.mkdirSync(누적);
  fs.writeFileSync(path.join(누적, '수요_lab-mn.json'), JSON.stringify({
    튄편: {
      [A]: { 곳: '유튜브', 채널: 'UCr1', 날짜: '2026-10-30', 갈래: '오팔린실사' },
      [B]: { 곳: '유튜브', 채널: 'UCr2', 날짜: '2026-10-30', 갈래: 'PULSE실사' },
      [C]: { 곳: '유튜브', 채널: 'UCr3', 날짜: '2026-10-30' },
    },
  }));
  const api = 갈래api({}, {
    [A]: 편(A, 'UCr1', 90000, '옛 실사'),
    [B]: 편(B, 'UCr2', 80000, '새 실사'),
    [C]: 편(C, 'UCr3', 70000, '일반 몽골'),
  });
  const 설정 = { 회차당: 0, 하루몫: 3800, 검색뒤여유: 300, 평소채널상한: 2, 누적: [], 갈래: { 'LAB 몽골': { 몫: 0, 지역: null, 언어: 'mn', 최소: 1000, 어: [], 누적: ['lab-mn'] } } };
  const r = await 뜨는.돌리기(뜨는.인자(['--출력', 폴더]), { api, 설정, 장부: path.join(폴더, '단위.json'), 누적폴더: 누적, 지금: () => 서울정오 });
  const ids = r.튄.map((x) => x.id).sort();
  assert.deepEqual(ids, [A, C].sort(), '실사 1곳 + 일반 몽골 1곳으로 분산된다(실사 2곳 독식 차단)');
});
