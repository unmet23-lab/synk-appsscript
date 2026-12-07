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

test('실제 설정 — 회차 14번 안, 갈래마다 지역 · 언어, LAB은 지역 제한 없이, 하루 몫이 LAB 한도 안', () => {
  const 실제 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수요스캔', '설정', '뜨는원본.json'), 'utf8'));
  const 차례 = 뜨는.검색차례(실제.갈래, 실제.회차당, 실제);
  assert.ok(차례.length <= 14);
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
