'use strict';
// 마감의 귀(tools/마감귀.js, 12-05) — 장 docs/오리진/판/261205-ALL-video-gate-hear-and-compare.md 「시험 계획」의 마감귀 줄을 갈래마다 하나 이상 시험한다.
// 듣는 쪽(agy) · 받아쓰기 · 정렬기 · 본보기 창고는 모두 넣어 주는 가짜이고, 소리는 지어낸 파형(220Hz와 3kHz 화음)이다.
// 실제 원고 · 장면 · 본보기 창고 · 귀 캐시는 쓰지 않는다 — 캐시 · 출력 · agy 설정은 모두 임시 폴더다.
// 소리 파일을 실제로 풀고 자르고 망가뜨리는 길은 ffmpeg가 있을 때만 돈다(CI에는 있다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const 귀 = require('../tools/마감귀.js');

const 뿌리 = path.join(__dirname, '..');
const 기본설정글 = fs.readFileSync(귀.기본설정, 'utf8');
const ffmpeg필요 = { skip: 귀.ffmpeg있나() ? false : 'ffmpeg가 없다' };
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const 정리글 = (s) => String(s || '').replace(/[^가-힣A-Za-z0-9]/g, '').toLowerCase();
const 줄이름 = (컷, 글, n = 1) => `귀-${컷 || '컷없음'}-${sha(정리글(글)).slice(0, 6)}-${n}`;
const 기본계정 = Object.freeze({ 이름: '기본', 집: null });
const 가까움 = (실제, 기대, 틈, 글) => assert.ok(Math.abs(실제 - 기대) <= 틈, `${글 || ''} ${실제} ≈ ${기대} ± ${틈}`);

// 이 파일 동안 귀 캐시 · agy 설정 · 계정 기억을 임시 자리로 돌린다(이 PC의 실제 캐시와 설정을 읽거나 고치지 않는다)
const 바깥 = fs.mkdtempSync(path.join(os.tmpdir(), '마감귀-환경-'));
const 환경이름 = ['SYNK_마감귀캐시', 'SYNK_AGY_SETTINGS', 'SYNK_AGY_ACCOUNTS_CACHE', 'SYNK_AGY_BIN', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_AGY_SINGLE_ACCOUNT'];
const 옛환경 = Object.fromEntries(환경이름.map((k) => [k, process.env[k]]));
const agy설정 = path.join(바깥, 'agy-settings.json');
test.before(() => {
  process.env.SYNK_마감귀캐시 = path.join(바깥, '캐시-기본');
  fs.writeFileSync(agy설정, '{}');
  process.env.SYNK_AGY_SETTINGS = agy설정;
  process.env.SYNK_AGY_ACCOUNTS_CACHE = path.join(바깥, 'accounts.json');
  for (const k of ['SYNK_AGY_BIN', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_AGY_SINGLE_ACCOUNT']) delete process.env[k];
});
test.after(() => {
  for (const [k, v] of Object.entries(옛환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(바깥, { recursive: true, force: true });
});
test.beforeEach(() => fs.writeFileSync(agy설정, '{}'));

function 임시(t, 머리 = '마감귀-') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 머리));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

// 시험의 바탕 설정 — 실제 설정 파일의 짜임(구간 값 · 고칠 곳 · 고칠 법 · 귀의 상한과 묶음)은 그대로 쓰되, 재어서 채우는 문턱 · 세기 · 컨셉 · 귀 갈래 ·
// 나쁜 본보기 갈래 · 섞기 전 목소리 무늬는 비운 데서 시작한다(실제 편으로 잰 값이 바뀌어도 동작 시험이 흔들리지 않게). 실제 파일의 값은 「설정 파일」 시험이 본다
function 바탕설정() {
  const s = JSON.parse(기본설정글);
  for (const x of Object.values(s.기계값)) { x.세기 = '보이기만'; x.문턱 = { 아래: null, 위: null }; delete x.컨셉; }
  for (const x of Object.values(s.모델의귀.갈래)) x.세기 = '끔';
  s.모델의귀.나쁜본보기갈래 = [];
  delete s.모델의귀.나쁜본보기만든것;
  s.섞기전목소리 = { ...s.섞기전목소리, 통파일: [], 줄파일: [] };
  return s;
}
// 바탕 설정을 고쳐 임시 파일로 쓴다
function 설정짓기(t, 고침 = () => {}) {
  const s = 바탕설정();
  고침(s);
  const f = path.join(임시(t, '마감귀-설정-'), '설정.json');
  fs.writeFileSync(f, JSON.stringify(s));
  return f;
}
const 귀켬 = (s, 갈래 = ['억양', '또렷함']) => { for (const g of 갈래) s.모델의귀.갈래[g].세기 = '확인'; };
const 빠르기걸림 = (s, 위 = 3, 세기 = '걸림') => { s.기계값.빠르기.문턱 = { 아래: null, 위 }; s.기계값.빠르기.세기 = 세기; };

/* 지어낸 소리 — 말 구간마다 220Hz + 3kHz 화음(4Hz로 오르내림), 그 밖은 아주 작은 바탕 소리(바탕을 키우면 곡이 큰 자리, 높은띠 0이면 먹먹한 목소리) */
function 파형(율, 길이초, 말들, { 바탕 = 0.002, 높은띠 = 1, 말크기 = 0.3 } = {}) {
  const n = Math.round(율 * 길이초);
  const x = new Float32Array(n);
  let s = 12345;
  const 난 = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff - 0.5; };
  for (let i = 0; i < n; i += 1) x[i] = 바탕 * 난() * 2;
  for (const [a, e] of 말들) {
    for (let i = Math.round(a * 율); i < Math.min(n, Math.round(e * 율)); i += 1) {
      const tt = i / 율;
      const 봉 = 0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * tt);
      x[i] += 말크기 * 봉 * (0.6 * Math.sin(2 * Math.PI * 220 * tt) + 0.4 * 높은띠 * Math.sin(2 * Math.PI * 3000 * tt));
    }
  }
  return x;
}
const 낱말짓기 = (글, a, e) => {
  const w = String(글).split(/\s+/).filter(Boolean);
  return w.map((x, i) => [x, +(a + ((e - a) * i) / w.length).toFixed(3), +(a + ((e - a) * (i + 1)) / w.length).toFixed(3)]);
};

/* 지어낸 편 하나. 줄들: [{ 컷, 글, 시작, 끝, 들림?(false면 받아쓰기에 없음), 들은글?(받아쓰기가 다르게 적음) }] — 소리에는 모든 줄의 말이 있다.
 * deps: 풀기(최종본이면 지어낸 파형, 다른 wav는 그 길이의 말소리) · 받아쓰기(줄마다 한 토막, 낱말은 구간에 고르게) ·
 * 정렬기(조각 wav의 길이를 쌓아 조각마다 그 안의 줄 낱말을 조각 기준 시각으로, 정렬고침(줄) → [시작, 끝]으로 바꿀 수 있다) */
function 편짓기(t, { 줄들, 길이초 = 10, 컷표 = null, 바탕 = 0.002, 정렬고침 = null, 정렬없음 = false, 정렬던짐 = false, 받아쓰기토막 = null } = {}) {
  const 편 = path.join(임시(t, '마감귀-편-'), '시험편');
  fs.mkdirSync(편, { recursive: true });
  if (컷표) fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(컷표));
  const 영상 = path.join(편, '최종.mp4');
  fs.writeFileSync(영상, `가짜 최종본 ${crypto.randomUUID()}`);
  const 말들 = 줄들.map((z) => [z.시작, z.끝]);
  const 기록 = { 풀기: [], 받아쓰기: [], 정렬기: [] };
  const 풀기 = (파일, 율) => {
    기록.풀기.push([path.basename(파일), 율]);
    if (path.resolve(파일) === path.resolve(영상)) return 파형(율, 길이초, 말들, { 바탕 });
    const L = 귀.wav길이(파일);
    return L == null ? new Float32Array(0) : 파형(율, L, [[0, L]]);
  };
  const 토막 = 받아쓰기토막 || 줄들.filter((z) => z.들림 !== false).map((z) => {
    const 글 = z.들은글 ?? z.글;
    return { 글, 시작: z.시작, 끝: z.끝, 낱말: 낱말짓기(글, z.시작, z.끝) };
  });
  const 받아쓰기 = async (arg) => { 기록.받아쓰기.push(arg); return { 토막 }; };
  const 정렬기 = async ({ 조각 }) => {
    기록.정렬기.push(조각.map((c) => ({ 글: c.글, 언어: c.언어, 길이: 귀.wav길이(c.소리) })));
    if (정렬던짐) throw new Error('정렬기 모델을 못 읽었다');
    if (정렬없음) return { 정렬: null, 정렬까닭: '정렬기가 안 깔렸다' };
    let 앞 = 0;
    return {
      정렬모델: '가짜 정렬기',
      정렬: 조각.map((c) => {
        const L = 귀.wav길이(c.소리);
        const 낱말 = [];
        for (const z of 줄들) {
          if (z.시작 >= 앞 - 1e-3 && z.시작 < 앞 + L && c.글.includes(z.글)) {
            const [a, e] = 정렬고침 ? 정렬고침(z) : [z.시작, z.끝];
            낱말.push(...낱말짓기(z.글, a - 앞, e - 앞));
          }
        }
        앞 += L;
        return 낱말;
      }),
    };
  };
  return { 편, 영상, 기록, deps: { 풀기, 받아쓰기, 정렬기 } };
}

/* 지어낸 본보기 창고(관문본보기.js의 고르기 · 편표식 약속 그대로) — 좋음 둘(1초) · 나쁨 하나(0.7초, 크기로 가린다) */
function 본보기짓기(t, { ok = true, 묶음지문 = '묶음-가' } = {}) {
  const d = 임시(t, '마감귀-본보기-');
  const 파일 = (n, L) => { const f = path.join(d, `${n}.wav`); 귀.wav쓰기(f, 파형(16000, L, [[0.1, L - 0.1]]), 16000); return f; };
  const 좋음 = [{ 번호: 'g1', 파일: 파일('g1', 1), 지문: 'g1지문' }, { 번호: 'g2', 파일: 파일('g2', 1), 지문: 'g2지문' }];
  const 나쁨 = [{ 번호: 'b1', 파일: 파일('b1', 0.7), 지문: 'b1지문', 흠갈래: '먹먹함', 만든것: true }];
  const 받은 = [];
  return {
    받은, 나쁨크기: fs.statSync(나쁨[0].파일).size,
    고르기: (opts) => { 받은.push(opts); return ok ? { ok: true, 좋음, 나쁨, 묶음지문, 공통씀: false } : { ok: false, 까닭: '말소리 칸에 본보기가 모자란다' }; },
    편표식: (p) => sha(path.basename(String(p))).slice(0, 12),
  };
}

/* 한판듣기와 같은 꼴의 가짜 듣기 — items를 salt로 섞어 clip_N 이름을 붙이고 파일마다 답한다. 대상의 들린말은 그 줄의 글(글들에서 지문으로 찾는다).
 * 답하기(fileMap 칸, 부름) → 바꿀 칸(null이면 그 파일을 답에서 뺀다). 본보기는 기본으로 좋음 통과 · 나쁨 불합격. 오류를 주면 { error }. */
function 듣기짓기(글들 = [], { 답하기 = () => ({}), 오류 = null, 덧답 = null, 뒤 = null } = {}) {
  const 지문표 = new Map(글들.map((g) => [sha(정리글(g)).slice(0, 6), g]));
  const 받은 = [];
  const fn = async ({ items, salt, 지시문짓기, 답틀 }) => {
    const 차례 = [...items].sort((a, b) => (sha(`${salt}\n${a.id}`) < sha(`${salt}\n${b.id}`) ? -1 : 1));
    const fileMap = {};
    차례.forEach((x, i) => { fileMap[`clip_${i + 1}.wav`] = { id: x.id, rel: x.rel, ...(x.ref ? { ref: true, expect: x.expect } : {}) }; });
    const 부름 = { items, salt, fileMap, 지시: 지시문짓기({ names: Object.keys(fileMap), 기준섞임: items.some((x) => x.ref) }), 답틀, 번째: 받은.length + 1 };
    받은.push(부름);
    if (뒤) 뒤(부름);
    if (오류) return { error: 오류 };
    const 결과 = [];
    for (const [파일, x] of Object.entries(fileMap)) {
      const 글 = x.ref ? '본보기 말' : 지문표.get(String(x.id).split('-')[2]) || '';
      const 기본 = { 파일, 들린말: 글, 말투: /[?？]\s*$/.test(글) ? '물음' : '평서', 기분: '차분', 자연스러움: '자연스러움', 어색한자리: '', 또렷함: '또렷함', 판정: x.ref && x.expect === 'broken' ? '불합격' : '통과', 까닭: '모델이 적은 까닭 글' };
      const 고침 = 답하기(x, 부름);
      if (고침 === null) continue;
      결과.push({ ...기본, ...고침 });
    }
    if (덧답) 결과.push(...덧답(부름));
    return { 결과, fileMap };
  };
  return { fn, 받은, 대상들: () => 받은.map((b) => b.items.filter((x) => !x.ref).map((x) => x.id)) };
}

/* 재기 한 번. 듣기 · 본보기를 주지 않으면 부르면 던지는 가짜를 넣는다 — 시험이 실제 agy나 실제 창고(관문본보기.js)에 닿지 않게 */
async function 재어(t, 짓은, { 설정 = null, 듣기 = null, 본보기 = null, 출력 = null, 캐시, 귀없이 = false, 줄파일 = null, 자막 = null, 덧deps = {} } = {}) {
  const 막은듣기 = async () => { throw new Error('시험이 듣기를 넣지 않았다'); };
  const 막은본보기 = { 고르기: () => ({ ok: false, 까닭: '시험이 본보기를 넣지 않았다' }), 편표식: () => '시험편표식0000' };
  return 귀.재기({
    편: 짓은.편, 영상: 짓은.영상, 출력, 설정파일: 설정 || 설정짓기(t), 귀없이, 자막, 줄파일, 캐시: 캐시 === undefined ? 임시(t, '마감귀-캐시-') : 캐시,
    deps: { ...짓은.deps, 본보기: 본보기 || 막은본보기, ...(덧deps.runAgy ? {} : { 듣기: 듣기 ? 듣기.fn || 듣기 : 막은듣기 }), ...덧deps },
  });
}
const 줄찾기 = (r, 이름) => r.귀.줄.find((z) => z.이름 === 이름);

// 시험 편의 기본 줄 넷(지어낸 대사)과 컷 둘(0~5초 · 5~10초)
const 줄넷 = Object.freeze([
  { 컷: 'C1', 글: '오늘 저녁 뭐 먹을까', 시작: 1.0, 끝: 2.6 },
  { 컷: 'C1', 글: '김치찌개 어때요', 시작: 3.0, 끝: 4.2 },
  { 컷: 'C2', 글: '좋아 바로 가자', 시작: 6.0, 끝: 7.2 },
  { 컷: 'C2', 글: '내일은 비가 온대요', 시작: 8.0, 끝: 9.4 },
]);
const 글넷 = 줄넷.map((z) => z.글);
const 이름넷 = 줄넷.map((z) => 줄이름(z.컷, z.글));
const 컷둘 = [{ cut: 'C1', t: 0, dur: 5 }, { cut: 'C2', t: 5, dur: 5 }];
const 원고표 = (줄들, detail = 컷둘, 덧 = {}) => ({ detail, 소리: { 원고: 줄들.map((z) => [z.컷, z.시작, z.글]), ...덧 } });

// 앞 회차의 귀결과.json을 편의 검수 폴더에 둔다
function 앞회차쓰기(편, 줄, 폴더 = '마감_20261201-0900') {
  const d = path.join(편, '검수', 폴더);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '귀결과.json'), JSON.stringify({ 판: 1, 최종: { 이름: '최종.mp4' }, 줄 }));
}
const 지금판 = (편) => path.join(편, '검수', '마감_20261205-1200', '판');

/* ───────── 설정 · 세기 ───────── */

test('설정 파일 — 항목과 갈래마다 뜻 · 세기 · 까닭 · 고칠 곳 · 고칠 법이 있고, 걸림 · 확인으로 켠 것은 문턱과 잰 편 셋 이상 · 잰 날이 있으며, 재지 않은 것은 문턱 없이 보이기만 · 끔이고, 모델의 귀는 확인까지만 켠다', () => {
  const s = 귀.설정읽기();
  const 날 = /^\d{4}-\d{2}-\d{2}$/;
  assert.equal(typeof s.마감관문에서돌림, 'boolean');
  assert.deepEqual(Object.keys(s.기계값).sort(), ['대역', '닮음', '말끝잘림', '빠르기', '첫머리잘림', '크기차', '편빠르기'].sort());
  for (const [k, x] of Object.entries(s.기계값)) {
    assert.ok(x.뜻 && x.고칠곳 && x.고칠법 && typeof x.까닭 === 'string' && x.까닭, k);
    assert.deepEqual(Object.keys(x.문턱).sort(), ['아래', '위'], k);
    const 쪽 = [x.문턱.아래, x.문턱.위];
    assert.ok(쪽.every((v) => v === null || Number.isFinite(v)), `${k}: 문턱은 수이거나 빈 값`);
    if (['걸림', '확인'].includes(x.세기)) {
      assert.ok(쪽.some((v) => v !== null), `${k}: 걸림 · 확인으로 켠 항목에는 문턱이 있다`);
      assert.ok(x.잰편수 >= 3 && 날.test(x.잰날) && x.까닭.length > 60, `${k}: 켠 항목에는 잰 편 셋 이상 · 잰 날 · 잰 숫자를 적은 까닭이 있다`);
    } else assert.deepEqual(x.문턱, { 아래: null, 위: null }, `${k}: 보이기만 · 끔인 항목에는 문턱을 적지 않는다`);
    if (x.잰편수 === 0) assert.deepEqual([x.잰날, x.까닭], [null, '재기 전'], `${k}: 재지 않은 항목`);
    else assert.ok(x.잰편수 >= 3 && 날.test(x.잰날) && x.까닭 !== '재기 전', `${k}: 잰 항목에는 잰 날과 까닭`);
    if (x.컨셉 !== undefined) assert.ok(Array.isArray(x.컨셉) && x.컨셉.length && x.컨셉.every((c) => typeof c === 'string' && c.trim()), `${k}: 컨셉은 이름의 목록`);
  }
  assert.deepEqual(Object.keys(s.모델의귀.갈래).sort(), ['또렷함', '억양']);
  for (const [k, x] of Object.entries(s.모델의귀.갈래)) {
    assert.ok(['확인', '끔'].includes(x.세기), `${k}: 모델의 귀는 확인까지만 켠다`);
    assert.ok(x.뜻 && x.고칠곳 && x.고칠법 && typeof x.까닭 === 'string' && x.까닭, k);
    if (x.세기 === '확인') assert.ok(x.잰편수 >= 3 && 날.test(x.잰날) && x.까닭.length > 60, `${k}: 켠 갈래에는 잰 편 셋 이상 · 잰 날 · 잰 숫자를 적은 까닭이 있다`);
    if (x.잰편수 === 0) assert.deepEqual([x.세기, x.잰날, x.까닭], ['끔', null, '재기 전'], `${k}: 재지 않은 갈래는 끔`);
    else assert.ok(날.test(x.잰날) && x.까닭 !== '재기 전', `${k}: 잰 갈래에는 잰 날과 까닭`);
  }
  for (const k of ['상한', '묶음']) assert.ok(Number.isInteger(s.모델의귀[k]) && s.모델의귀[k] >= 1, `모델의귀.${k}`);
  assert.ok(Number.isInteger(s.모델의귀.다시듣기) && s.모델의귀.다시듣기 >= 0);
  assert.ok(s.모델의귀.들린말닮음최소 > 0 && s.모델의귀.들린말닮음최소 < 1);
  assert.ok(Array.isArray(s.모델의귀.나쁜본보기갈래) && s.모델의귀.나쁜본보기갈래.every((g) => typeof g === 'string' && g.trim()));
  assert.ok(s.모델의귀.나쁜본보기만든것 == null || typeof s.모델의귀.나쁜본보기만든것 === 'boolean', '나쁜본보기만든것은 참 · 거짓이거나 비운다');
  assert.ok(Array.isArray(s.섞기전목소리.통파일) && Array.isArray(s.섞기전목소리.줄파일));
  for (const k of ['감정자리', '겉의결']) {
    const v = s.견줌[k];
    assert.ok(['켬', '끔'].includes(v.상태), `견줌.${k}`);
    assert.ok(typeof v.까닭 === 'string' && v.까닭, `견줌.${k}`);
    // 켠 칸은 되돌려 잰 날과 숫자, 잰 숫자를 적은 까닭이 있고, 「단계」 · 「컨셉」 한정은 이름의 목록이다(판 도구가 그 단계 · 그 컨셉의 편에서만 싣는다)
    if (v.상태 === '켬') assert.ok(날.test(v.잰날) && v.숫자 && typeof v.숫자 === 'object' && v.까닭.length > 60, `견줌.${k}: 켠 칸에는 잰 날 · 숫자 · 까닭`);
    for (const 한정 of ['단계', '컨셉']) if (v[한정] != null) assert.ok(Array.isArray(v[한정]) && v[한정].length && v[한정].every((x) => typeof x === 'string' && x.trim()), `견줌.${k}.${한정}은 이름의 목록`);
    if (v.단계 != null) assert.ok(v.단계.every((x) => ['시작 그림', '영상에서 뜬 장'].includes(x)), `견줌.${k}.단계는 관문의 두 단계 이름`);
  }
  assert.match(s.기계값.빠르기.고칠법, /새로 읽힌다/);
  assert.match(s.기계값.크기차.고칠법, /섞음/);
  // 구간을 맞추는 문은 실제 편으로 재어 채웠다 — 구간맞추기와 재기가 읽는 이름이 모두 수로 있고, 버린 「두 시각 대조」는 없다
  for (const k of ['정렬한번초', '나눌자리찾기초', '정렬이른허용초', '정렬늦은허용초', '정렬끝이른한계초', '겹침최소', '줄안빈자리초', '가장자리글자초', '가장자리덧초', '빠르기한계', '앞뒤붙임초', '받아쓰기최소맞음']) {
    assert.ok(Number.isFinite(s.구간[k]) && s.구간[k] > 0, `구간.${k}`);
  }
  assert.equal(s.구간.두시각차이초, undefined);
  assert.ok(s.구간.잰편수 >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(s.구간.잰날) && s.구간.까닭.length > 100);
});

test('세기 — 기계 값 항목마다 문턱 아래 · 위 밖이면 그 세기(걸림 · 확인)로 걸고 안이면 걸지 않으며, 보이기만은 숫자만 · 끔은 보이지도 않고, 문턱 없는 걸림은 보이기만으로 읽고 알린다', (t) => {
  const 설정 = JSON.parse(기본설정글);
  const 문턱 = { 빠르기: { 아래: 3, 위: 7 }, 첫머리잘림: { 위: 0.5 }, 말끝잘림: { 위: 0.5 }, 크기차: { 아래: 6 }, 대역: { 아래: -12 }, 닮음: { 아래: 0.8 }, 편빠르기: { 아래: 3.5, 위: 6.5 } };
  const 안 = { 빠르기: 5, 첫머리잘림: 0, 말끝잘림: 0, 크기차: 15, 대역: -3, 닮음: 0.95, 편빠르기: 5 };
  const 밖 = { 빠르기: [8.2, '위'], 첫머리잘림: [1, '위'], 말끝잘림: [1, '위'], 크기차: [2, '아래'], 대역: [-18, '아래'], 닮음: [0.5, '아래'], 편빠르기: [3, '아래'] };
  for (const 세기 of ['걸림', '확인']) {
    for (const [k, x] of Object.entries(문턱)) { 설정.기계값[k].세기 = 세기; 설정.기계값[k].문턱 = { 아래: null, 위: null, ...x }; }
    for (const k of Object.keys(문턱)) {
      const 안매김 = 귀.세기매기기({ [k]: 안[k] }, 설정);
      assert.deepEqual(안매김.걸린, [], `${k} ${세기} 문턱 안`);
      assert.deepEqual(안매김.보인[k], { 값: 안[k], 세기 });
      const m = 귀.세기매기기({ [k]: 밖[k][0] }, 설정);
      assert.equal(m.걸린.length, 1, `${k} ${세기} 문턱 밖`);
      assert.deepEqual([m.걸린[0].항목, m.걸린[0].값, m.걸린[0].세기, m.걸린[0].쪽], [k, 밖[k][0], 세기, 밖[k][1]]);
      assert.equal(m.걸린[0].고칠법, 설정.기계값[k].고칠법);
      assert.equal(m.걸린[0].고칠곳, 설정.기계값[k].고칠곳);
    }
  }
  assert.equal(귀.세기매기기({ 빠르기: 2.5 }, 설정).걸린[0].쪽, '아래', '빠르기는 느린 쪽도 건다');
  assert.deepEqual(귀.세기매기기({ 빠르기: null }, 설정).걸린, [], '재지 못한 값은 걸지 않는다');
  // 편이 보이기만으로 내려가면 문턱 밖이어도 숫자만
  const 내림 = 귀.세기매기기({ 빠르기: 8.2 }, 설정, { 보이기만: true });
  assert.deepEqual([내림.걸린, 내림.보인.빠르기], [[], { 값: 8.2, 세기: '보이기만' }]);
  설정.기계값.빠르기.세기 = '보이기만';
  assert.deepEqual(귀.세기매기기({ 빠르기: 8.2 }, 설정).걸린, []);
  assert.deepEqual(귀.세기매기기({ 빠르기: 8.2 }, 설정).보인.빠르기, { 값: 8.2, 세기: '보이기만' });
  설정.기계값.빠르기.세기 = '끔';
  assert.deepEqual(귀.세기매기기({ 빠르기: 8.2 }, 설정), { 걸린: [], 보인: {}, 알림: [] });
  설정.기계값.빠르기 = { ...설정.기계값.빠르기, 세기: '걸림', 문턱: { 아래: null, 위: null } };
  const 빈문턱 = 귀.세기매기기({ 빠르기: 99 }, 설정);
  assert.deepEqual(빈문턱.걸린, []);
  assert.equal(빈문턱.보인.빠르기.세기, '보이기만');
  assert.match(빈문턱.알림[0], /빠르기: 문턱 없이 세기만 「걸림」이라 보이기만으로 읽었다/);
  // 설정 꼴이 틀리면 읽지 않는다
  const 틀린 = path.join(임시(t), '틀린.json');
  fs.writeFileSync(틀린, JSON.stringify({ ...JSON.parse(기본설정글), 기계값: { 빠르기: { 세기: '세게' } } }));
  assert.throws(() => 귀.설정읽기(틀린), /세기는 걸림 · 확인 · 보이기만 · 끔/);
});

test('기계 값 — 빠르기는 음절/초, 곡이 크면 크기차가 작고, 2~5kHz가 빠지면 대역이 작고, 경계에 붙어 말이 큰 채 시작하거나 첫 낱말이 받아쓰기에 없으면 첫머리 잘림, 닮음은 원고와 받아 적은 글', () => {
  const 율 = 16000;
  const 줄들 = [{ 이름: 'a', 글: '오늘 저녁 뭐 먹을까', 시작: 1, 끝: 2.6 }, { 이름: 'b', 글: '김치찌개 어때요', 시작: 3.5, 끝: 5 }];
  const 낱말들 = [['오늘', 1, 1.4], ['저녁', 1.4, 1.8], ['뭐', 1.8, 2.1], ['먹을까', 2.1, 2.6], ['김치찌개', 3.5, 4.3], ['어때요', 4.3, 5]];
  const 말 = [[1, 2.6], [3.5, 5]];
  const 맑은 = 귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, 줄들, { 낱말들 });
  assert.equal(맑은[0].이름, 'a');
  assert.equal(맑은[0].값.빠르기, 5, '8음절 / 1.6초');
  assert.equal(맑은[1].값.빠르기, 4.67, '7음절 / 1.5초');
  assert.deepEqual([맑은[0].값.첫머리잘림, 맑은[0].값.말끝잘림, 맑은[1].값.첫머리잘림], [0, 0, 0]);
  assert.equal(맑은[0].값.닮음, 1);
  assert.equal(맑은[0].들은글, '오늘저녁뭐먹을까');
  assert.ok(맑은[0].값.크기차 > 30, `조용한 바탕 위 말 ${맑은[0].값.크기차}`);
  가까움(맑은[0].값.대역, -3.5, 1.5, '220Hz 0.6 · 3kHz 0.4 화음');
  // 곡이 크면 크기차가 작다
  const 시끄러운 = 귀.기계값재기({ 표본: 파형(율, 6, 말, { 바탕: 0.25 }), 율 }, 줄들, { 낱말들 });
  assert.ok(시끄러운[0].값.크기차 < 10 && 시끄러운[0].값.크기차 < 맑은[0].값.크기차 - 20, `곡에 묻힌 말 ${시끄러운[0].값.크기차}`);
  // 먹먹하면 대역이 작다
  const 먹먹 = 귀.기계값재기({ 표본: 파형(율, 6, 말, { 높은띠: 0 }), 율 }, 줄들, { 낱말들 });
  assert.ok(먹먹[0].값.대역 < 맑은[0].값.대역 - 20, `먹먹한 말 ${먹먹[0].값.대역}`);
  // 잘림 — 컷 경계(3.5초)에 붙어 말이 큰 채 시작하면 첫머리, 첫 낱말이 받아쓰기에 없으면 첫머리, 끝 낱말이 없으면 말끝
  const 경계 = 귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, 줄들, { 낱말들, 경계들: [3.5] });
  assert.equal(경계[1].값.첫머리잘림, 1);
  assert.deepEqual(경계[1].잘림근거, ['첫머리: 시작이 소리 토막 경계에 붙어 있다']);
  assert.equal(경계[0].값.첫머리잘림, 0, '경계에서 먼 줄은 그대로');
  const 빠짐 = 귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, [{ ...줄들[0], 첫낱말빠짐: true, 끝낱말빠짐: true }], { 낱말들 });
  assert.deepEqual([빠짐[0].값.첫머리잘림, 빠짐[0].값.말끝잘림], [1, 1]);
  assert.deepEqual(빠짐[0].잘림근거, ['첫머리: 첫 낱말이 받아쓰기에 없다', '말끝: 끝 낱말이 받아쓰기에 없다']);
  // 원고가 없는 편(받아 적은 글로 얻은 줄)은 닮음과 낱말 빠짐을 재지 않는다
  const 원고없음 = 귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, [{ ...줄들[0], 첫낱말빠짐: true }], { 낱말들, 원고있음: false });
  assert.deepEqual([원고없음[0].값.닮음, 원고없음[0].값.첫머리잘림], [null, 0]);
  // 원고와 다르게 들리면 닮음이 작다 · 받아쓰기가 없으면 닮음은 null · 숫자는 한자어 · 고유어 읽기로도 견준다
  const 다른 = 귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, [줄들[0]], { 낱말들: [['오늘', 1, 1.4], ['저녁은', 1.4, 1.9], ['안', 1.9, 2.1], ['먹어', 2.1, 2.6]] });
  assert.ok(다른[0].값.닮음 < 0.8, String(다른[0].값.닮음));
  assert.equal(귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, [줄들[0]])[0].값.닮음, null);
  assert.equal(귀.닮음셈('10시에 만나', '열시에 만나'), 1, '고유어 읽기');
  assert.equal(귀.닮음셈('2층으로 가요', '이층으로 가요'), 1, '한자어 읽기');
  // 구간이 없는 줄은 값이 모두 null
  assert.deepEqual(Object.values(귀.기계값재기({ 표본: 파형(율, 6, 말), 율 }, [{ 이름: 'x', 글: '가나', 시작: null, 끝: null }])[0].값), [null, null, null, null, null, null]);
});

/* ───────── 줄 얻기 ───────── */

test('줄 얻기 — 컷표 원고 → 소리.줄파일 → 「소리」 칸 따옴표 대사 → 받아쓰기 차례로 처음 있는 길을 쓰고, 못 읽은 줄파일은 알리고 다음 길로 간다', (t) => {
  const 편 = 임시(t);
  fs.mkdirSync(path.join(편, 'vo'));
  fs.writeFileSync(path.join(편, 'vo', '줄.txt'), '# 주석 줄\n첫째 줄 대사\n\n둘째 줄 대사\n');
  const 표 = {
    detail: [{ cut: 'C1', t: 0, dur: 5, 소리: '몽글이 「오늘 뭐 해?」라고 묻고 「흠」 하고 웃는다' }, { cut: 'C2', t: 5, dur: 5, 소리: '바람 소리만' }],
    소리: { 원고: [['C1', 1.0, '원고 첫 줄'], { 컷: 'C2', 글: '원고 둘째 줄' }, ['C2', '  ']], 줄파일: 'vo/줄.txt' },
  };
  let r = 귀.줄얻기({ 표, 편 });
  assert.equal(r.길, '원고');
  assert.deepEqual(r.줄.map((z) => [z.컷, z.글]), [['C1', '원고 첫 줄'], ['C2', '원고 둘째 줄']], '[컷, 초…, 글]과 {컷, 글} 둘 다, 빈 글은 뺀다');
  delete 표.소리.원고;
  r = 귀.줄얻기({ 표, 편 });
  assert.equal(r.길, '줄파일');
  assert.deepEqual(r.줄.map((z) => [z.컷, z.글]), [[null, '첫째 줄 대사'], [null, '둘째 줄 대사']]);
  표.소리.줄파일 = 'vo/없는.txt';
  r = 귀.줄얻기({ 표, 편 });
  assert.equal(r.길, '따옴표');
  assert.match(r.알림.join(' '), /소리\.줄파일을 못 읽었다/);
  assert.deepEqual(r.줄.map((z) => [z.컷, z.글]), [['C1', '오늘 뭐 해?']], '「흠」 같은 감탄은 대사가 아니다');
  delete 표.소리.줄파일;
  표.detail[0].소리 = '바람 소리만';
  r = 귀.줄얻기({ 표, 편 });
  assert.deepEqual([r.길, r.줄], ['받아쓰기', []]);
  assert.equal(귀.줄얻기({}).길, '받아쓰기', '컷표가 없어도 받아쓰기 길');
  // 줄파일의 꼴 — .json(글 목록 · {글, 컷}) · .srt
  const j = path.join(편, '줄.json');
  fs.writeFileSync(j, JSON.stringify([{ 글: '가 나', 컷: 'C1' }, '다 라', { text: '마 바' }, '']));
  assert.deepEqual(귀.줄파일읽기(j).map((z) => [z.컷, z.글]), [['C1', '가 나'], [null, '다 라'], [null, '마 바']]);
  const srt = path.join(편, '자막.srt');
  fs.writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,500\n<i>첫 자막</i>\n\n2\n00:00:03,000 --> 00:00:04,000\n둘째\n자막\n');
  assert.deepEqual(귀.줄파일읽기(srt), [{ 글: '첫 자막', 컷: null, 힌트: [1, 2.5] }, { 글: '둘째 자막', 컷: null, 힌트: [3, 4] }]);
});

test('인자 줄 — --자막 · --줄로 준 줄이 컷표 원고보다 먼저이고(컷표는 고치지 않는다), 둘을 함께 주면 사용법 오류(3)', async (t) => {
  const 편 = 임시(t);
  const 줄 = path.join(편, '줄.txt');
  fs.writeFileSync(줄, '인자로 준 줄\n');
  const srt = path.join(편, '자막.srt');
  fs.writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,000\n자막 줄\n');
  const 표 = 원고표(줄넷);
  assert.equal(귀.줄얻기({ 표, 편, 자막: srt }).길, '인자 --자막');
  assert.deepEqual(귀.줄얻기({ 표, 편, 줄파일: 줄 }).줄.map((z) => z.글), ['인자로 준 줄']);
  // 재기에서도 — 컷표 원고가 있는 편을 --줄로 잰다
  const 짓은 = 편짓기(t, { 줄들: 줄넷.slice(0, 2), 컷표: 원고표([{ 컷: 'C1', 글: '컷표 원고만의 줄', 시작: 1 }]) });
  const 줄파일 = path.join(임시(t), '줄.txt');
  fs.writeFileSync(줄파일, 글넷.slice(0, 2).join('\n'));
  const 컷표전 = fs.readFileSync(path.join(짓은.편, '컷표.json'), 'utf8');
  const r = await 재어(t, 짓은, { 줄파일 });
  assert.equal(r.귀.줄얻은길, '인자 --줄');
  assert.deepEqual(r.귀.줄.map((z) => z.글), 글넷.slice(0, 2));
  assert.equal(fs.readFileSync(path.join(짓은.편, '컷표.json'), 'utf8'), 컷표전);
  // 명령 — --자막과 --줄을 함께 주면 3
  const 옛 = console.error; console.error = () => {};
  try {
    assert.equal(await 귀.main([짓은.편, '--영상', 짓은.영상, '--자막', srt, '--줄', 줄]), 3);
    assert.equal(await 귀.main([짓은.편]), 3, '--영상이 없다');
    assert.equal(await 귀.main([path.join(짓은.편, '없는 편'), '--영상', 짓은.영상]), 3);
    assert.equal(await 귀.main([]), 3);
  } finally { console.error = 옛; }
});

test('받아쓰기 길 — 원고가 없으면 받아쓰기 토막을 줄로 재고 닮음 · 정렬기를 쓰지 않으며 「원고가 없어…」를 적고, 받아쓰기도 말을 못 찾으면 「말 없음」, 소리 줄기가 없어도 「말 없음」', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷 });
  const r = await 재어(t, 짓은);
  assert.equal(r.귀.줄얻은길, '받아쓰기');
  assert.ok(r.귀.상태까닭.includes(귀.원고없음글));
  assert.equal(r.귀.상태, '잼');
  assert.deepEqual(r.귀.줄.map((z) => z.글), 글넷);
  assert.ok(r.귀.줄.every((z) => z.값.닮음 === null && z.값.빠르기 > 0 && z.컷 === null && /^귀-컷없음-/.test(z.이름)));
  assert.equal(r.귀.정렬.길, '받아쓰기 토막');
  assert.equal(짓은.기록.정렬기.length, 0);
  assert.equal(짓은.기록.받아쓰기[0].언어, null, '원고가 없으면 언어를 정하지 않는다');
  assert.equal(r.끝코드, 0);
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.match(귀.보고고치기('# 보고\n', 결과), new RegExp(귀.원고없음글));
  // 받아쓰기도 말을 못 찾으면
  const 빈 = 편짓기(t, { 줄들: 줄넷, 받아쓰기토막: [{ 글: '음', 시작: 1, 끝: 1.2, 낱말: [['음', 1, 1.2]] }] });
  const r2 = await 재어(t, 빈);
  assert.deepEqual([r2.귀.상태, r2.귀.모델의귀.상태, r2.귀.줄.length, r2.끝코드], ['말 없음', '들을 줄 없음', 0, 0]);
  // 소리 줄기가 없는 최종본 — 원고가 없으면 「말 없음」, 컷표에 대사가 있으면 「소리 없음」 걸림(끝 코드 1, GD5)
  const 무음 = 편짓기(t, { 줄들: 줄넷 });
  무음.deps.풀기 = () => new Float32Array(0);
  const r3 = await 재어(t, 무음);
  assert.deepEqual([r3.귀.상태, r3.귀.상태까닭, r3.끝코드], ['말 없음', ['최종본에 소리 줄기가 없다'], 0]);
  assert.equal(무음.기록.받아쓰기.length, 0);
  const 무음대사 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  무음대사.deps.풀기 = () => new Float32Array(0);
  const r4 = await 재어(t, 무음대사);
  assert.deepEqual([r4.귀.상태, r4.귀.상태까닭, r4.끝코드], ['소리 없음', ['대사가 4줄 있는데 최종본에 소리 줄기가 없다'], 1]);
  // 「소리 없음」은 수.걸림에도 하나로 들어가 귀결과.json · 판 도구 요약 · 영상관문대조가 같은 걸림 1을 읽는다(origin-261205-video-gate-e GD2)
  assert.equal(r4.귀.수.걸림, 1);
  assert.equal(귀.귀결과만들기(r4.귀).수.걸림, 1);
});

/* ───────── 구간 ───────── */

test('구간 — 정렬기 시각이 바탕이고(받아쓰기가 줄의 시작을 앞 쉼 쪽으로 당겨도 정렬기 시작을 쓴다), 정렬기가 가장자리를 쉼 쪽으로 옮겼으면 그쪽만 받아쓰기 시각으로 고쳐 적으며, 정렬기가 없거나 실패하면 받아쓰기 낱말 시각으로 맞추고 구간에 기대는 값을 숫자만 보인다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬고침: (z) => [z.시작 + 0.1, z.끝 + 0.1] });
  const r = await 재어(t, 짓은);
  assert.equal(r.귀.줄얻은길, '원고');
  assert.deepEqual(r.귀.정렬, { 길: '정렬기', 모델: '가짜 정렬기', 조각수: 1, 고친줄: 0 });
  assert.deepEqual(짓은.기록.정렬기[0].map((c) => [c.글, c.언어]), [[글넷.join(' '), 'ko']]);
  for (const [i, z] of 줄넷.entries()) {
    const 줄 = r.귀.줄[i];
    assert.equal(줄.구간길, '정렬기');
    가까움(줄.시작, z.시작 + 0.1, 0.002, `${줄.이름} 시작은 정렬기 시각`);
    가까움(줄.끝, z.끝 + 0.1, 0.002);
    assert.deepEqual(줄.받아쓰기시각, [z.시작, z.끝]);
    assert.equal(줄.구간고침, undefined);
    assert.equal(줄.판정, '통과');
  }
  // 받아쓰기가 줄의 첫 낱말을 앞 쉼 쪽으로 당겨도(실제 편에서 줄의 절반이 0.3초 넘게, 많게는 1초 넘게 당겨졌다) 정렬기 시작을 그대로 쓴다
  const 당긴시작 = [0.2, 2.65, 4.6, 7.25];
  const 당긴토막 = 줄넷.map((z, i) => { const w = 낱말짓기(z.글, z.시작, z.끝); w[0] = [w[0][0], 당긴시작[i], w[0][2]]; return { 글: z.글, 시작: 당긴시작[i], 끝: z.끝, 낱말: w }; });
  const 당김 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 받아쓰기토막: 당긴토막 }));
  assert.equal(당김.귀.수.못맞춤, 0, '받아쓰기 시작이 1.4초까지 일러도 줄을 버리지 않는다');
  assert.equal(당김.귀.정렬.고친줄, 0);
  for (const [i, z] of 줄넷.entries()) {
    가까움(당김.귀.줄[i].시작, z.시작, 0.002, '정렬기 시작');
    가까움(당김.귀.줄[i].끝, z.끝, 0.002);
    assert.deepEqual(당김.귀.줄[i].받아쓰기시각, [당긴시작[i], z.끝]);
  }
  // 정렬기가 줄의 끝을 다음 줄 쪽으로 늘리거나(+2초) 시작을 앞 쉼으로 옮기면(−1.5초) 그 가장자리만 받아쓰기 시각으로 고친다
  const 옮긴 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬고침: (z) => (z === 줄넷[0] ? [z.시작, z.끝 + 2] : z === 줄넷[2] ? [z.시작 - 1.5, z.끝] : [z.시작, z.끝]) });
  const 고침 = await 재어(t, 옮긴);
  assert.equal(고침.귀.정렬.고친줄, 2);
  assert.deepEqual(고침.귀.줄.map((z) => [z.시작, z.끝, z.구간길]), 줄넷.map((z) => [z.시작, z.끝, '정렬기']));
  assert.deepEqual(고침.귀.줄.map((z) => z.구간고침 || null), [['끝을 받아쓰기로(정렬기가 2.00초 늦음)'], null, ['시작을 받아쓰기로(정렬기가 1.50초 이름)'], null]);
  assert.equal(고침.귀.수.못맞춤, 0);
  // 정렬기가 안 깔렸으면 — 받아쓰기 시각은 줄의 시작을 이르게 잡으니 빠르기 문턱 밖이어도 걸지 않고 숫자만 보인다
  const 없음 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  const r2 = await 재어(t, 없음, { 설정: 설정짓기(t, (s) => { 빠르기걸림(s, 1); s.기계값.편빠르기.문턱 = { 아래: null, 위: 1 }; s.기계값.편빠르기.세기 = '걸림'; }) });
  assert.equal(r2.귀.정렬.길, '받아쓰기 낱말 시각');
  assert.ok(r2.귀.경고.some((s) => /정렬기 없이 받아쓰기 낱말 시각으로 맞췄다\(정렬기가 안 깔렸다\)/.test(s)));
  for (const [i, z] of 줄넷.entries()) {
    assert.equal(r2.귀.줄[i].구간길, '받아쓰기');
    assert.deepEqual([r2.귀.줄[i].시작, r2.귀.줄[i].끝], [z.시작, z.끝]);
    assert.deepEqual([r2.귀.줄[i].보인.빠르기.세기, r2.귀.줄[i].걸린항목, r2.귀.줄[i].판정], ['보이기만', [], '통과']);
    assert.ok(r2.귀.줄[i].값.빠르기 > 1, '숫자는 그대로 보인다');
  }
  assert.deepEqual([r2.귀.편.보인.편빠르기.세기, r2.귀.편.판정], ['보이기만', '통과']);
  assert.ok(r2.귀.상태까닭.includes(귀.거친구간글) && r2.귀.경고.includes(귀.거친구간글));
  assert.equal(r2.끝코드, 0);
  assert.match(귀.보고고치기('# 보고\n', 귀.귀결과만들기(r2.귀)), new RegExp(귀.거친구간글));
  // 정렬기가 던지면
  const 던짐 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬던짐: true });
  const r3 = await 재어(t, 던짐);
  assert.equal(r3.귀.정렬.길, '받아쓰기 낱말 시각');
  assert.ok(r3.귀.경고.some((s) => /정렬기를 못 돌려/.test(s)));
  assert.ok(r3.귀.줄.every((z) => z.시작 !== null));
  assert.ok(r3.귀.상태까닭.includes(귀.거친구간글));
  // 정렬기로 맞춘 편의 보고에는 그 말이 없다
  assert.doesNotMatch(귀.보고고치기('# 보고\n', 귀.귀결과만들기(r.귀)), new RegExp(귀.거친구간글));
});

test('구간 못 맞춤 — 정렬기와 받아쓰기가 줄을 다른 자리에 댔거나, 정렬기 끝이 받아쓰기보다 0.5초 넘게 이르거나, 받아쓰기가 못 들은 가장자리 낱말이 떨어지거나 늘어졌거나, 어느 쪽이 줄을 찾지 못한 줄은 「구간 못 맞춤」이고 재지도 듣지도 않는다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬고침: (z) => (z === 줄넷[1] ? [z.시작 + 1.5, z.끝 + 1.5] : [z.시작, z.끝]) });
  const 듣기 = 듣기짓기(글넷);
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t) });
  const 벌어진 = r.귀.줄[1];
  assert.equal(벌어진.판정, '구간 못 맞춤');
  assert.equal(벌어진.못맞춤까닭, '정렬기와 받아쓰기가 줄을 다른 자리에 댔다(겹침 0%)');
  assert.deepEqual([벌어진.시작, 벌어진.끝, 벌어진.값, 벌어진.구간고침], [null, null, null, undefined]);
  assert.ok(!듣기.대상들().flat().includes(벌어진.이름), '못 맞춘 줄은 듣지 않는다');
  assert.equal(r.귀.수.못맞춤, 1);
  assert.equal(r.귀.상태, '잼', '넷 가운데 하나는 절반을 넘지 않는다');
  // 한 줄(세 낱말, 받아쓰기는 1~2.5초)로 보는 구간맞추기의 문
  const 한줄 = [{ 글: '가나다 라마바 사아자' }];
  const 받셋 = [['가나다', 1, 1.5], ['라마바', 1.5, 2], ['사아자', 2, 2.5]];
  const 맞춤 = (정, 받2 = 받셋, 설정구간 = {}) => 귀.구간맞추기({ 줄들: 한줄, 받아쓴낱말: 받2, 정렬낱말: 정, 설정구간 })[0];
  assert.equal(맞춤([['가나다', 2.4, 2.9], ['라마바', 2.9, 3.4], ['사아자', 3.4, 3.9]]).못맞춤, '정렬기와 받아쓰기가 줄을 다른 자리에 댔다(겹침 7%)');
  assert.equal(맞춤([['가나다', 1, 1.3], ['라마바', 1.3, 1.6], ['사아자', 1.6, 1.9]]).못맞춤, '정렬기 끝이 받아쓰기보다 0.60초 이르다');
  // 끝 낱말을 4초 뒤(다음 줄 앞)로 옮겼으면 끝만 받아쓰기로 — 옮겨진 낱말은 고친 구간 밖이라 빈 자리로 세지 않는다
  const 옮김 = 맞춤([['가나다', 1, 1.5], ['라마바', 1.5, 2], ['사아자', 6, 6.5]]);
  assert.deepEqual([옮김.시작, 옮김.끝, 옮김.못맞춤, 옮김.고침], [1, 2.5, null, ['끝을 받아쓰기로(정렬기가 4.00초 늦음)']]);
  // 0.3초 안의 차이는 정렬기를 그대로 쓴다(받아쓰기 끝은 0.2초 안팎으로 흔들린다)
  const 그대로 = 맞춤([['가나다', 0.8, 1.5], ['라마바', 1.5, 2], ['사아자', 2, 2.75]]);
  assert.deepEqual([그대로.시작, 그대로.끝, 그대로.고침], [0.8, 2.75, []]);
  // 받아쓰기가 첫 낱말을 못 들었으면 그 가장자리는 확인할 수 없다 — 정렬기가 그 낱말을 줄에서 떨어뜨렸거나 길게 늘렸으면 못 맞춤
  const 받둘 = [['라마바', 5.5, 6], ['사아자', 6, 6.5]];
  assert.equal(맞춤([['가나다', 1, 1.5], ['라마바', 5.5, 6], ['사아자', 6, 6.5]], 받둘).못맞춤, '줄 안에 4.00초의 빈 자리가 있다');
  assert.equal(맞춤([['가나다', 1, 5.5], ['라마바', 5.5, 6], ['사아자', 6, 6.5]], 받둘).못맞춤, '받아쓰기에 없는 첫 낱말을 정렬기가 4.50초로 늘렸다');
  const 받앞둘 = [['가나다', 1, 1.5], ['라마바', 1.5, 2]];
  assert.equal(맞춤([['가나다', 1, 1.5], ['라마바', 1.5, 2], ['사아자', 2, 6.5]], 받앞둘).못맞춤, '받아쓰기에 없는 끝 낱말을 정렬기가 4.50초로 늘렸다');
  const 붙은 = 맞춤([['가나다', 5, 5.5], ['라마바', 5.5, 6], ['사아자', 6, 6.5]], 받둘);
  assert.deepEqual([붙은.시작, 붙은.끝, 붙은.못맞춤], [5, 6.5, null], '못 들은 가장자리 낱말이 줄에 붙어 있으면 정렬기를 쓴다');
  // 고친 구간이 글자 수에 견줘 터무니없이 짧으면(초당 15음절 넘음) 재지 않는다
  assert.equal(맞춤([['가나다', 2, 2.5], ['라마바', 2.5, 3], ['사아자', 3, 3.5]]).못맞춤, '구간이 글자 수에 견줘 너무 짧다(18.0음절/초)');
  // 문은 설정 「구간」에서 읽는다
  assert.equal(맞춤([['가나다', 1, 1.5], ['라마바', 1.5, 2], ['사아자', 2, 2.75]], 받셋, { 정렬늦은허용초: 0.2 }).끝, 2.5);
  assert.equal(맞춤([['가나다', 2.4, 2.9], ['라마바', 2.9, 3.4], ['사아자', 3.4, 3.9]], 받셋, { 겹침최소: 0.05, 정렬늦은허용초: 5, 빠르기한계: 100 }).못맞춤, null);
  // 정렬 · 받아쓰기가 줄을 못 찾은 경우(구간맞추기)
  const 줄들 = [{ 글: '가나다 라마바' }, { 글: '사아자 차카' }];
  const 받 = [['가나다', 0, 0.5], ['라마바', 0.5, 1]];
  const 정 = [['가나다', 0, 0.5], ['라마바', 0.5, 1], ['사아자', 2, 2.5], ['차카', 2.5, 3]];
  assert.deepEqual(귀.구간맞추기({ 줄들, 받아쓴낱말: 받, 정렬낱말: 정 }).map((g) => g.못맞춤), [null, '받아쓰기가 그 줄을 찾지 못했다']);
  assert.deepEqual(귀.구간맞추기({ 줄들, 받아쓴낱말: [...받, ['사아자', 2, 2.5], ['차카', 2.5, 3]], 정렬낱말: 정.slice(0, 2) }).map((g) => g.못맞춤), [null, '정렬기가 줄을 맞추지 못했다']);
  // 첫 · 끝 낱말 빠짐은 받아쓰기로 센다
  const 빠짐 = 귀.구간맞추기({ 줄들: [{ 글: '오늘 저녁 뭐 먹을까' }], 받아쓴낱말: [['저녁', 1, 1.4], ['뭐', 1.4, 1.7], ['먹을까', 1.7, 2.2]] });
  assert.deepEqual([빠짐[0].첫낱말빠짐, 빠짐[0].끝낱말빠짐, 빠짐[0].시작], [true, false, 1]);
});

test('5분 넘는 소리 — 가장 조용한 자리(받아쓰기 줄 구간 밖 먼저)에서 정렬기 한 번 길이(설정 정렬한번초) 안쪽 토막으로 나누고, 토막 시각을 더해 줄 시각을 맞춘다', async (t) => {
  // 나눌자리 — 310초 · 620초 소리
  const 띠 = (초, 조용) => { const a = new Float64Array(초 * 100).fill(-30); for (const [k, v] of 조용) a[k] = v; return a; };
  assert.deepEqual(귀.나눌자리(띠(310, [[29500, -80], [27000, -70]]), 310, { 한번초: 300, 찾을초: 20, 피할: [[294, 296]] }), [[0, 270], [270, 310]], '더 조용해도 말 구간 안(295초)은 피한다');
  assert.deepEqual(귀.나눌자리(띠(310, [[29500, -80]]), 310, { 한번초: 300, 찾을초: 20 }), [[0, 295], [295, 310]]);
  const 셋 = 귀.나눌자리(띠(620, []), 620, { 한번초: 300, 찾을초: 20 });
  assert.equal(셋.length, 3);
  assert.ok(셋.every(([a, z]) => z - a <= 300 && z > a));
  assert.equal(셋[2][1], 620);
  assert.deepEqual(귀.나눌자리(띠(200, []), 200), [[0, 200]], '5분 안이면 나누지 않는다');
  // 재기 — 정렬한번초를 4초로 줄여 10초 소리를 나눠 맞춘다
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => { s.구간.정렬한번초 = 4; s.구간.나눌자리찾기초 = 2; }) });
  const 조각 = 짓은.기록.정렬기[0];
  assert.ok(조각.length >= 3, `조각 ${조각.length}`);
  assert.ok(조각.every((c) => c.길이 <= 4 + 1e-6), JSON.stringify(조각));
  assert.deepEqual(조각.map((c) => c.글).join(' ').split(' ').filter(Boolean), 글넷.join(' ').split(' '), '모든 줄이 한 토막에만 든다');
  assert.equal(r.귀.정렬.조각수, 조각.length);
  for (const [i, z] of 줄넷.entries()) {
    가까움(r.귀.줄[i].시작, z.시작, 0.002, '토막 시각을 더한 줄 시작');
    가까움(r.귀.줄[i].끝, z.끝, 0.002);
  }
});

test('보이기만 — 구간을 못 맞춘 줄이 절반을 넘으면 그 편의 귀는 문턱 밖이어도 숫자만 보이고 모델의 귀도 듣지 않으며 끝 코드 2', async (t) => {
  const 줄들 = 줄넷.slice(0, 3).map((z, i) => (i ? { ...z, 들림: false } : z));
  const 짓은 = 편짓기(t, { 줄들, 컷표: 원고표(줄들) });
  const 듣기 = 듣기짓기(글넷);
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => { 빠르기걸림(s, 1); 귀켬(s); }), 듣기, 본보기: 본보기짓기(t) });
  assert.equal(r.귀.상태, '보이기만');
  assert.match(r.귀.상태까닭.join(' '), /2\/3로 절반을 넘어/);
  assert.equal(r.귀.줄[0].판정, '통과');
  assert.deepEqual(r.귀.줄[0].걸린항목, []);
  assert.equal(r.귀.줄[0].보인.빠르기.세기, '보이기만');
  assert.equal(r.귀.모델의귀.상태, '보이기만');
  assert.equal(듣기.받은.length, 0);
  assert.equal(r.끝코드, 2);
  assert.match(귀.보고고치기('# 보고\n', 귀.귀결과만들기(r.귀)), /구간을 못 맞춘 줄이 절반을 넘어 귀는 숫자만 보였다/);
});

test('붙이기 — 줄 앞뒤로 0.25초까지 붙이되 이웃 줄과의 틈의 절반을 넘지 않고, 소리 처음 · 끝 밖으로 나가지 않으며 못 맞춘 줄은 붙이지 않는다', async (t) => {
  assert.deepEqual(귀.붙이기([{ 시작: 1, 끝: 2 }, { 시작: 2.1, 끝: 3 }, { 시작: null, 끝: null }, { 시작: 5, 끝: 5.9 }], 6), [[0.75, 2.05], [2.05, 3.25], null, [4.75, 6]]);
  assert.deepEqual(귀.붙이기([{ 시작: 0.05, 끝: 1 }], 10), [[0, 1.25]]);
  assert.deepEqual(귀.붙이기([{ 시작: 1, 끝: 2 }, { 시작: 2, 끝: 3 }], 10), [[0.75, 2], [2, 3.25]], '맞닿은 줄은 붙이지 않는다');
  assert.deepEqual(귀.붙이기([{ 시작: 1, 끝: 2 }, { 시작: 2.1, 끝: 3 }], 10, 0.02), [[0.98, 2.02], [2.08, 3.02]], '설정의 앞뒤붙임초를 따른다');
  // 재기는 붙인 구간을 귀.json에 남긴다(기본 설정의 앞뒤붙임초 0.25 — 잰 구간의 끝이 참 자리보다 0.23초까지 일렀다)
  const 가까운 = [{ 컷: 'C1', 글: '오늘 저녁 뭐 먹을까', 시작: 1, 끝: 2.6 }, { 컷: 'C1', 글: '김치찌개 어때요', 시작: 2.7, 끝: 3.9 }];
  const r = await 재어(t, 편짓기(t, { 줄들: 가까운, 컷표: 원고표(가까운) }));
  assert.deepEqual(r.귀.줄.map((z) => z.붙인), [[0.75, 2.65], [2.65, 4.15]]);
  const 좁게 = await 재어(t, 편짓기(t, { 줄들: 가까운, 컷표: 원고표(가까운) }), { 설정: 설정짓기(t, (s) => { s.구간.앞뒤붙임초 = 0.1; }) });
  assert.deepEqual(좁게.귀.줄.map((z) => z.붙인), [[0.9, 2.65], [2.65, 4]]);
});

/* ───────── 모델의 귀 ───────── */

test('본보기 대조 — 좋은 본보기를 불합격 · 나쁜 본보기를 통과로 들은 회차는 버리고 순서를 바꿔(retry-1) 한 번 더 듣고, 또 어긋나면 「못 믿음」, 나쁜 본보기의 「확인」은 받는다', async (t) => {
  const 본보기 = 본보기짓기(t).고르기({});
  const 대상 = [{ 이름: 줄이름('C1', '가나다'), 파일: path.join(os.tmpdir(), '없어도 되는.wav') }];
  const 첫만틀림 = 듣기짓기(['가나다'], { 답하기: (x, 부름) => (x.id === '본보기g1' && 부름.번째 === 1 ? { 판정: '불합격' } : {}) });
  const r1 = await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 첫만틀림.fn });
  assert.deepEqual([r1.ok, r1.믿음, r1.회차, r1.호출], [true, true, 2, 2]);
  assert.deepEqual(첫만틀림.받은.map((b) => b.salt), ['', 'retry-1']);
  assert.deepEqual(r1.버린회차, ['본보기 어긋남: 좋은 본보기 본보기g1를 불합격으로 들음']);
  assert.equal(r1.답[대상[0].이름].들린말, '가나다');
  assert.deepEqual(첫만틀림.받은[0].items.map((x) => [x.id, !!x.ref, x.expect || null]), [[대상[0].이름, false, null], ['본보기g1', true, 'ok'], ['본보기g2', true, 'ok'], ['본보기b1', true, 'broken']]);
  // 두 번 다 어긋나면 못 믿음
  const 늘틀림 = 듣기짓기(['가나다'], { 답하기: (x) => (x.id === '본보기b1' ? { 판정: '통과' } : {}) });
  const r2 = await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 늘틀림.fn, salt: 'confirm-x' });
  assert.deepEqual([r2.ok, r2.믿음, r2.호출], [true, false, 2]);
  assert.match(r2.까닭, /나쁜 본보기 본보기b1를 통과로 들음/);
  assert.deepEqual(늘틀림.받은.map((b) => b.salt), ['confirm-x', 'confirm-x-retry-1']);
  // 나쁜 본보기를 「확인」으로 들은 것은 받는다(통과만 틀림)
  const 확인 = 듣기짓기(['가나다'], { 답하기: (x) => (x.id === '본보기b1' ? { 판정: '확인' } : {}) });
  assert.deepEqual(await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 확인.fn }).then((r) => [r.믿음, r.호출]), [true, 1]);
  // 본보기 판정이 답에서 빠져도 그 회차를 믿지 않는다
  const 빠짐 = 듣기짓기(['가나다'], { 답하기: (x) => (x.id === '본보기g2' ? null : {}) });
  const r4 = await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 빠짐.fn });
  assert.deepEqual([r4.믿음, r4.호출], [false, 2]);
  assert.match(r4.까닭, /본보기g2 판정 빠짐/);
  // 재기 — 못 믿음이면 편은 「귀 못 믿음」, 기계 값은 그대로, 끝 코드 2
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 재기틀림 = 듣기짓기(글넷, { 답하기: (x) => (x.id === '본보기b1' ? { 판정: '통과' } : {}) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기: 재기틀림, 본보기: 본보기짓기(t) });
  assert.deepEqual([r.귀.상태, r.귀.모델의귀.상태, r.끝코드], ['귀 못 믿음', '못 믿음', 2]);
  assert.equal(재기틀림.받은.length, 2, '첫 묶음에서 두 번 어긋나면 멈춘다');
  assert.ok(r.귀.줄.every((z) => z.판정 === '못 들음' && z.값.빠르기 > 0));
  assert.equal(귀.귀결과만들기(r.귀).모델의귀.갈래, '못 믿음');
});

test('답 오염 — 요청하지 않은 파일(clip_99)이나 같은 파일의 두 판정이 온 회차는 버리고 순서를 바꿔 한 번 더 듣고, 또 그러면 그 묶음은 못 들음', async (t) => {
  const fileMap = { 'clip_1.wav': { id: '줄1' }, 'clip_2.wav': { id: '본보기g1', ref: true, expect: 'ok' } };
  const 한칸 = (파일) => ({ 파일, 들린말: '가', 말투: '평서', 기분: '', 자연스러움: '자연스러움', 어색한자리: '', 또렷함: '또렷함', 판정: '통과', 까닭: '' });
  assert.match(귀.귀답읽기([한칸('clip_1.wav'), 한칸('clip_99.wav')], fileMap).error, /요청하지 않은 파일 판정이 왔다: clip_99\.wav/);
  assert.match(귀.귀답읽기([한칸('clip_1.wav'), 한칸('clip_1')], fileMap).error, /같은 파일 판정이 두 번 왔다: clip_1\.wav/);
  assert.match(귀.귀답읽기([], fileMap).error, /비었다/);
  const 읽음 = 귀.귀답읽기([한칸('clip_1'), { ...한칸('clip_2.wav'), 판정: '이상한 값', 말투: '노래' }], fileMap);
  assert.deepEqual(읽음.기준, [{ id: '본보기g1', expect: 'ok', 판정: '확인' }], '모르는 판정은 확인으로');
  assert.equal(읽음.대상.줄1.들린말, '가');
  const 본보기 = 본보기짓기(t).고르기({});
  const 대상 = [{ 이름: 줄이름('C1', '가나다'), 파일: 'x.wav' }];
  const 오염 = 듣기짓기(['가나다'], { 덧답: () => [한칸('clip_99.wav')] });
  const r = await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 오염.fn });
  assert.deepEqual([r.ok, r.호출], [false, 2]);
  assert.match(r.까닭, /답 꼴이 계속 틀렸다\(요청하지 않은 파일 판정이 왔다: clip_99\.wav\)/);
  const 두번 = 듣기짓기(['가나다'], { 덧답: (부름) => [한칸(Object.keys(부름.fileMap)[0])] });
  assert.match((await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 두번.fn })).까닭, /같은 파일 판정이 두 번 왔다/);
  // 한 번만 오염이면 다시 들은 답을 쓴다
  const 한번 = 듣기짓기(['가나다'], { 덧답: (부름) => (부름.번째 === 1 ? [한칸('clip_99.wav')] : []) });
  assert.deepEqual(await 귀.귀한묶음듣기({ 대상, 본보기, 듣기: 한번.fn }).then((x) => [x.ok, x.믿음, x.호출]), [true, true, 2]);
  // 재기 — 그 묶음은 못 들음, 편은 「모델의 귀 못 들음」
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 재기오염 = 듣기짓기(글넷, { 덧답: () => [한칸('clip_99.wav')] });
  const rr = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기: 재기오염, 본보기: 본보기짓기(t) });
  assert.deepEqual([rr.귀.모델의귀.상태, rr.귀.상태, rr.끝코드], ['못 들음', '모델의 귀 못 들음', 2]);
  assert.equal(귀.귀결과만들기(rr.귀).모델의귀.갈래, '답 꼴');
});

test('들린 말 그라운딩 — 모델이 받아 적은 말이 로컬 받아쓰기와 어긋난 줄은 그 답을 버리고(판정에 쓰지 않음) 못 들음으로 둔다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 듣기 = 듣기짓기(글넷, { 답하기: (x) => (x.id === 이름넷[2] ? { 들린말: '전혀 다른 문장을 들었다고 한다', 자연스러움: '어색함' } : {}) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t) });
  const 버린 = 줄찾기(r, 이름넷[2]);
  assert.deepEqual(버린.모델, { 결과: '버림', 까닭: '들린 말이 로컬 받아쓰기와 어긋나 답을 버렸다' });
  assert.equal(버린.판정, '못 들음');
  assert.ok(!듣기.받은.some((b) => b.salt === `confirm-${이름넷[2]}`), '버린 답으로 확인 청취를 하지 않는다');
  assert.equal(줄찾기(r, 이름넷[0]).판정, '통과');
  // 버린 줄도 판정을 얻지 못한 줄이다 — 한 줄이라도 있으면 「들음」(끝 코드 0)으로 넘기지 않는다(origin-261205-…-close-r2 GA12 · 옛 기대 「들음」을 고쳤다)
  assert.equal(r.귀.모델의귀.상태, '못 들음');
  assert.match(r.귀.모델의귀.까닭, /4개 중 1개의 판정을 얻지 못했다\(답 빠짐 0 · 받아쓰기와 어긋나 버림 1/);
  assert.equal(r.끝코드, 2);
  assert.equal(r.귀.모델의귀.안들은줄수, 1);
  assert.equal(r.귀.모델의귀.들은줄수, 3);
});

test('확인 청취 — 걸린 줄은 그 줄과 본보기만 순서를 바꿔 한 번 더 듣고, 두 번 다 같은 갈래면 확인 · 갈리면 참고 · 다시 못 들으면 참고(다시못들음)', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const [A, B, C, D] = 이름넷;
  const 듣기 = 듣기짓기(글넷, {
    답하기: (x, 부름) => {
      const 확인청취 = 부름.salt.startsWith('confirm-');
      if (x.id === A) return { 자연스러움: '어색함', 어색한자리: '끝이 올라간다' };
      if (x.id === B) return 확인청취 ? {} : { 자연스러움: '어색함' };
      if (x.id === C) return 확인청취 ? null : { 자연스러움: '어색함' };
      return {};
    },
  });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t) });
  assert.deepEqual(듣기.받은.map((b) => b.salt), ['', `confirm-${A}`, `confirm-${B}`, '', `confirm-${C}`]);
  assert.deepEqual(듣기.대상들(), [[A, D, B], [A], [B], [C], [C]], '긴 줄부터 셋씩 묶고, 확인 청취는 그 줄 하나 + 본보기 셋');
  assert.equal(듣기.받은[1].items.filter((x) => x.ref).length, 3);
  const a = 줄찾기(r, A);
  assert.deepEqual([a.판정, a.출처, a.갈래, a.모델.결과, a.모델.들은횟수], ['확인', ['모델'], ['억양'], '확인', 2]);
  assert.deepEqual([줄찾기(r, B).판정, 줄찾기(r, B).모델.결과, 줄찾기(r, B).모델.들은횟수], ['참고', '참고', 2]);
  assert.deepEqual([줄찾기(r, C).판정, 줄찾기(r, C).모델.다시못들음], ['참고', true]);
  assert.equal(줄찾기(r, D).판정, '통과');
  assert.deepEqual([r.귀.모델의귀.상태, r.귀.모델의귀.agy호출, r.끝코드], ['들음', 5, 0], '모델의 귀는 확인까지만 — 막지 않는다');
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.deepEqual(결과.먼저들어보실자리.map((z) => z.이름), [A]);
  assert.deepEqual(결과.줄.map((z) => z.이름), [A], '참고는 귀결과 줄에 싣지 않는다');
  // 모델의 귀 설정에 걸림을 적어도 확인까지만 낸다
  const r2 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, (s) => { s.모델의귀.갈래.억양.세기 = '걸림'; }), 듣기: 듣기짓기(글넷, { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함' } : {}) }), 본보기: 본보기짓기(t) });
  assert.equal(줄찾기(r2, A).판정, '확인');
  assert.equal(r2.끝코드, 0);
  assert.ok(r2.귀.경고.some((s) => /모델의 귀는 확인까지만 낸다/.test(s)));
});

test('문장부호와 말투 — 원고가 물음표로 끝나는데 물음으로 안 들리거나, 물음표가 없는데 물음으로 들리면 말투로 걸고, 원고가 없는 편은 대지 않는다', async (t) => {
  const 켠 = new Set(['억양']);
  const 답 = (x) => ({ 말투: '평서', 자연스러움: '자연스러움', 또렷함: '또렷함', 판정: '통과', ...x });
  assert.deepEqual([...귀.답갈래(답(), { 원고글: '밥 먹었어?', 켠 })], ['말투']);
  assert.deepEqual([...귀.답갈래(답(), { 원고글: '밥 먹었어？」', 켠 })], ['말투'], '전각 물음표 · 닫는 괄호 뒤');
  assert.deepEqual([...귀.답갈래(답({ 말투: '물음' }), { 원고글: '밥 먹었어?', 켠 })], []);
  assert.deepEqual([...귀.답갈래(답({ 말투: '물음' }), { 원고글: '밥 먹었어.', 켠 })], ['말투']);
  assert.deepEqual([...귀.답갈래(답({ 말투: '물음' }), { 원고글: null, 켠 })], [], '원고가 없으면 대지 않는다');
  assert.deepEqual([...귀.답갈래(답({ 말투: '물음' }), { 원고글: '밥 먹었어.', 켠: new Set(['또렷함']) })], [], '억양 갈래가 꺼져 있으면 대지 않는다');
  assert.deepEqual([...귀.답갈래(답({ 또렷함: '곡이나 바탕에 묻힘' }), { 켠: new Set(['또렷함']) })], ['묻힘']);
  assert.deepEqual([...귀.답갈래(답({ 판정: '불합격' }), { 켠 })], ['억양'], '갈래 없이 불합격이면 억양');
  // 재기 — 물음표 원고를 평서로 들으면 확인(말투)
  const 줄들 = [{ 컷: 'C1', 글: '내일 시간 있어?', 시작: 1, 끝: 2.2 }, ...줄넷.slice(2)];
  const 듣기 = 듣기짓기(줄들.map((z) => z.글), { 답하기: (x) => (x.id === 줄이름('C1', '내일 시간 있어?') ? { 말투: '평서' } : {}) });
  const r = await 재어(t, 편짓기(t, { 줄들, 컷표: 원고표(줄들) }), { 설정: 설정짓기(t, (s) => 귀켬(s, ['억양'])), 듣기, 본보기: 본보기짓기(t) });
  assert.deepEqual([줄찾기(r, 줄이름('C1', '내일 시간 있어?')).판정, 줄찾기(r, 줄이름('C1', '내일 시간 있어?')).갈래], ['확인', ['말투']]);
  // 원고 없는 편 — 물음으로 들어도 말투로 걸지 않는다
  const 받편 = 편짓기(t, { 줄들: 줄넷 });
  const 받듣기 = 듣기짓기(글넷, { 답하기: (x) => (x.ref ? {} : { 말투: '물음' }) });
  const r2 = await 재어(t, 받편, { 설정: 설정짓기(t, (s) => 귀켬(s, ['억양'])), 듣기: 받듣기, 본보기: 본보기짓기(t) });
  assert.ok(r2.귀.줄.every((z) => z.판정 === '통과'), JSON.stringify(r2.귀.줄.map((z) => z.판정)));
});

test('열두 줄 상한과 고르는 차례 — 앞 회차의 모델 확인 줄이 먼저, 그다음 문턱에 가까운 줄, 그다음 긴 줄이고, 상한 밖 줄은 못 들음', async (t) => {
  const 첫글자 = [...'가나다라마바사아자차카타파하'];
  const 열넷 = 첫글자.map((c, k) => ({ 컷: 'C1', 글: k === 5 ? '바나다라마 바사아자' : `${c}나다 라마`, 시작: 1 + 2 * k, 끝: (k === 7 ? 2.6 : 2.2) + 2 * k }));
  const 이름들 = 열넷.map((z) => 줄이름('C1', z.글));
  const 컷표 = 원고표(열넷, [{ cut: 'C1', t: 0, dur: 30 }]);
  // 빠르기 문턱(보이기만 — 걸지는 않고 가까움만 센다) 위 8: 5번(7.5음절/초)이 가장 가깝고, 7번(긴 줄, 3.1음절/초)이 가장 멀다
  const 짓은 = 편짓기(t, { 줄들: 열넷, 컷표, 길이초: 30 });
  앞회차쓰기(짓은.편, [{ 이름: 이름들[13], 컷: 'C1', 초: [27, 28.2], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] }]);
  const 듣기 = 듣기짓기(열넷.map((z) => z.글));
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => { 귀켬(s); s.기계값.빠르기.문턱 = { 아래: null, 위: 8 }; }), 듣기, 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  const 차례 = [13, 5, 0, 1, 2, 3, 4, 6, 8, 9, 10, 11];
  assert.deepEqual(듣기.대상들(), [차례.slice(0, 3), 차례.slice(3, 6), 차례.slice(6, 9), 차례.slice(9, 12)].map((묶) => 묶.map((k) => 이름들[k])));
  assert.deepEqual([r.귀.모델의귀.들은줄수, r.귀.모델의귀.안들은줄수], [12, 2]);
  assert.deepEqual([줄찾기(r, 이름들[7]).판정, 줄찾기(r, 이름들[12]).판정], ['못 들음', '못 들음']);
  assert.equal(줄찾기(r, 이름들[13]).판정, '통과', '앞 회차 확인이 다시 들어 풀렸다');
  assert.equal(r.귀.수.못들음, 2);
  // 문턱이 없으면(가까움이 모두 같으면) 앞 회차 확인 다음은 긴 줄
  const 짓은2 = 편짓기(t, { 줄들: 열넷, 컷표, 길이초: 30 });
  앞회차쓰기(짓은2.편, [{ 이름: 이름들[13], 컷: 'C1', 초: [27, 28.2], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] }]);
  const 듣기2 = 듣기짓기(열넷.map((z) => z.글));
  const r2 = await 재어(t, 짓은2, { 설정: 설정짓기(t, (s) => { 귀켬(s); s.모델의귀.상한 = 4; }), 듣기: 듣기2, 본보기: 본보기짓기(t) });
  assert.deepEqual(듣기2.대상들().flat(), [13, 7, 0, 1].map((k) => 이름들[k]), '설정 상한 4');
  assert.equal(r2.귀.모델의귀.안들은줄수, 10);
});

test('소리.귀판단 — 일부러 그렇게 둔 줄은 걸림을 확인으로 한 단계만 내리고 「일부러」와 까닭을 남겨 먼저 들어 보실 자리 목록에 싣는다', async (t) => {
  const [A, B] = 이름넷;
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷, 컷둘, { 귀판단: { [A]: '놀란 장면이라 일부러 빠르게 읽혔다', [이름넷[3]]: '   ' } }) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => 빠르기걸림(s, 3)) });
  const a = 줄찾기(r, A);
  assert.deepEqual([a.판정, a.일부러, a.출처], ['확인', '놀란 장면이라 일부러 빠르게 읽혔다', ['기계']]);
  assert.deepEqual(a.걸린항목.map((x) => [x.항목, x.세기]), [['빠르기', '걸림']], '건 항목은 그대로 남긴다');
  assert.equal(줄찾기(r, B).판정, '걸림');
  assert.equal(줄찾기(r, 이름넷[3]).판정, '걸림', '빈 까닭은 귀판단이 아니다');
  assert.equal(r.귀.수.일부러, 1);
  assert.equal(r.끝코드, 1, '다른 걸림이 남아 있다');
  const 결과 = 귀.귀결과만들기(r.귀);
  const 먼저 = 결과.먼저들어보실자리.find((z) => z.이름 === A);
  assert.deepEqual([먼저.판정, 먼저.일부러], ['확인', '놀란 장면이라 일부러 빠르게 읽혔다']);
  assert.match(귀.보고고치기('# 보고\n', 결과), /\(일부러: 놀란 장면이라 일부러 빠르게 읽혔다\)/);
  // 귀판단만 남은 편은 걸림이 없다(끝 코드 0)
  const 하나 = [줄넷[0]];
  const r2 = await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나, 컷둘, { 귀판단: { [A]: '일부러' } }) }), { 설정: 설정짓기(t, (s) => 빠르기걸림(s, 3)) });
  assert.deepEqual([r2.귀.줄[0].판정, r2.끝코드], ['확인', 0]);
});

test('캐시 — 자른 줄의 지문 · 본보기 묶음지문 · 모델이 같으면 다시 듣지 않고(받아쓰기도 캐시), 본보기 묶음이 바뀌면 다시 듣는다', async (t) => {
  const 캐시 = 임시(t, '마감귀-캐시-');
  const 설정 = 설정짓기(t, 귀켬);
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const A = 이름넷[0];
  const 답하기 = (x) => (x.id === A ? { 자연스러움: '어색함' } : {});
  const 첫듣기 = 듣기짓기(글넷, { 답하기 });
  const r1 = await 재어(t, 짓은, { 설정, 듣기: 첫듣기, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(첫듣기.받은.length, 3, '묶음 둘 + A 확인 청취');
  const 둘째듣기 = 듣기짓기(글넷, { 답하기 });
  const r2 = await 재어(t, 짓은, { 설정, 듣기: 둘째듣기, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(둘째듣기.받은.length, 0, '같은 지문은 다시 듣지 않는다');
  assert.equal(짓은.기록.받아쓰기.length, 1, '받아쓰기도 캐시');
  assert.equal(r2.귀.받아쓰기.길, '캐시');
  assert.ok(r2.귀.줄.every((z) => z.모델.캐시 === true));
  assert.deepEqual(r2.귀.줄.map((z) => z.판정), r1.귀.줄.map((z) => z.판정));
  assert.equal(줄찾기(r2, A).판정, '확인');
  assert.equal(r2.귀.모델의귀.agy호출, 0);
  assert.ok(fs.readdirSync(캐시).every((n) => /^귀-[0-9a-f]{64}\.json$/.test(n)));
  // 본보기 묶음이 바뀌면 다시 듣는다
  const 셋째듣기 = 듣기짓기(글넷, { 답하기 });
  await 재어(t, 짓은, { 설정, 듣기: 셋째듣기, 본보기: 본보기짓기(t, { 묶음지문: '묶음-나' }), 캐시 });
  assert.equal(셋째듣기.받은.length, 3);
  assert.equal(귀.캐시열쇠('소리', '묶음', '모델', '원고?', '갈래'), sha('소리\n묶음\n모델\n원고?\n갈래'));
  // 캐시 자리 — 인자 > 환경 변수 > %LOCALAPPDATA%\synk\마감귀캐시
  assert.equal(귀.캐시자리('C:/주어진'), 'C:/주어진');
  assert.equal(귀.캐시자리(), process.env.SYNK_마감귀캐시);
});

test('줄 이름 — 귀-<컷>-<글 지문 6자>-<같은 컷 · 같은 글의 몇 번째>, 같은 말이 한 컷에 두 번 나오면 1 · 2, 다른 컷은 1부터, 컷이 없으면 컷없음', async (t) => {
  const 줄들 = 귀.이름짓기([{ 컷: 'C1', 글: '좋아!' }, { 컷: 'C1', 글: '좋아' }, { 컷: 'C2', 글: '좋아' }, { 컷: null, 글: '좋아' }, { 컷: 'C1', 글: '싫어' }]);
  assert.deepEqual(줄들.map((z) => z.이름), [줄이름('C1', '좋아', 1), 줄이름('C1', '좋아', 2), 줄이름('C2', '좋아', 1), 줄이름(null, '좋아', 1), 줄이름('C1', '싫어', 1)]);
  assert.match(줄들[0].이름, /^귀-C1-[0-9a-f]{6}-1$/);
  // 재기 — 한 컷에서 같은 말 두 번
  const 두번 = [{ 컷: 'C1', 글: '좋아 바로 가자', 시작: 1, 끝: 2.2 }, { 컷: 'C1', 글: '좋아 바로 가자', 시작: 3, 끝: 4.2 }, { 컷: 'C2', 글: '좋아 바로 가자', 시작: 6, 끝: 7.2 }];
  const r = await 재어(t, 편짓기(t, { 줄들: 두번, 컷표: 원고표(두번) }));
  assert.deepEqual(r.귀.줄.map((z) => z.이름), [줄이름('C1', '좋아 바로 가자', 1), 줄이름('C1', '좋아 바로 가자', 2), 줄이름('C2', '좋아 바로 가자', 1)]);
  assert.deepEqual(r.귀.줄.map((z) => z.시작), [1, 3, 6]);
});

test('섞기 전 목소리 — 억양 · 말투로만 걸린 줄을 다시 들을 때만, 줄 파일은 컷 이름이 들고 길이가 0.1초 안으로 맞는 하나일 때, 통 파일은 최종본 길이와 맞을 때만 쓴다', async (t) => {
  const [A, B, C] = 이름넷;
  const 무늬 = (s, 통 = []) => { 귀켬(s); s.섞기전목소리.줄파일 = ['vo/*.wav']; s.섞기전목소리.통파일 = 통; };
  const 짓기 = (통길이 = null) => {
    const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
    fs.mkdirSync(path.join(짓은.편, 'vo'));
    const 쓰기 = (n, L) => 귀.wav쓰기(path.join(짓은.편, 'vo', n), new Float32Array(Math.round(L * 16000)), 16000);
    쓰기('C1_첫줄.wav', 1.6); // A(1.6초)와 맞음
    쓰기('C1_둘째.wav', 1.2); // B(1.2초)와 맞지만 B는 또렷함으로 걸린다
    쓰기('C2_셋째.wav', 2.0); // C(1.2초)와 안 맞음
    if (통길이) { fs.mkdirSync(path.join(짓은.편, '통')); 귀.wav쓰기(path.join(짓은.편, '통', '목소리.wav'), new Float32Array(Math.round(통길이 * 16000)), 16000); }
    return 짓은;
  };
  const 답하기 = (x) => (x.id === A || x.id === C ? { 자연스러움: '어색함' } : x.id === B ? { 또렷함: '먹먹함', 자연스러움: '어색함' } : {});
  const 확인파일 = (듣기, 이름) => { const b = 듣기.받은.find((x) => x.salt === `confirm-${이름}`); return b.items.find((x) => x.id === 이름).path; };
  const 듣기 = 듣기짓기(글넷, { 답하기 });
  const 짓은 = 짓기();
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => 무늬(s)), 듣기, 본보기: 본보기짓기(t) });
  assert.equal(확인파일(듣기, A), path.join(짓은.편, 'vo', 'C1_첫줄.wav'));
  assert.equal(줄찾기(r, A).모델.들은소리, '섞기 전');
  assert.equal(path.basename(확인파일(듣기, B)), `${B}.wav`, '또렷함으로도 걸린 줄은 최종본에서 자른 소리로');
  assert.equal(path.basename(확인파일(듣기, C)), `${C}.wav`, '길이가 안 맞는 줄 파일은 쓰지 않는다');
  assert.equal(줄찾기(r, C).모델.들은소리, '최종본');
  assert.deepEqual([줄찾기(r, A).판정, 줄찾기(r, B).판정, 줄찾기(r, C).판정], ['확인', '확인', '확인']);
  // 통 파일 — 최종본(10초)과 길이가 맞으면 같은 구간을 잘라 쓴다
  const 듣기2 = 듣기짓기(글넷, { 답하기 });
  await 재어(t, 짓기(10), { 설정: 설정짓기(t, (s) => 무늬(s, ['통/*.wav'])), 듣기: 듣기2, 본보기: 본보기짓기(t) });
  assert.equal(path.basename(확인파일(듣기2, A)), `${A}__섞기전.wav`);
  assert.equal(path.basename(확인파일(듣기2, C)), `${C}__섞기전.wav`);
  // 통 파일 길이가 0.1초 넘게 다르면 쓰지 않고 줄 파일로
  const 듣기3 = 듣기짓기(글넷, { 답하기 });
  const 짓은3 = 짓기(10.5);
  await 재어(t, 짓은3, { 설정: 설정짓기(t, (s) => 무늬(s, ['통/*.wav'])), 듣기: 듣기3, 본보기: 본보기짓기(t) });
  assert.equal(확인파일(듣기3, A), path.join(짓은3.편, 'vo', 'C1_첫줄.wav'));
  assert.equal(path.basename(확인파일(듣기3, C)), `${C}.wav`);
  // 무늬가 비면(첫 값) 찾지 않는다
  assert.deepEqual(귀.글롭찾기(짓은.편, []), []);
  assert.deepEqual(귀.글롭찾기(짓은.편, ['**/*.wav']).map((f) => path.relative(짓은.편, f).replace(/\\/g, '/')), ['vo/C1_둘째.wav', 'vo/C1_첫줄.wav', 'vo/C2_셋째.wav']);
});

test('구독 통로 — 청취준비(구독 설정 확인)가 막으면 한판듣기 · agy를 부르지 않고 「못 들음(구독 설정 막힘)」, 열리면 마감귀 지시문 · 답 틀로 빈 방에서 clip_N만 들려준다', async (t) => {
  const 하나 = [줄넷[0]];
  const 설정 = 설정짓기(t, 귀켬);
  const 본보기 = 본보기짓기(t);
  const 받은 = [];
  const runAgy = async (arg) => {
    const names = fs.readdirSync(arg.cwd).filter((n) => n !== 'schema.json').sort();
    const 크기 = Object.fromEntries(names.map((n) => [n, fs.statSync(path.join(arg.cwd, n)).size]));
    const sf = arg.args[arg.args.indexOf('--json-schema') + 1];
    받은.push({ names, 크기, 지시: JSON.parse(arg.input).message.content, 스키마: JSON.parse(fs.readFileSync(sf, 'utf8')), args: arg.args, cwd: arg.cwd, env: arg.env });
    const 결과 = names.map((n) => ({ 파일: n, 들린말: 하나[0].글, 말투: '평서', 기분: '차분', 자연스러움: '자연스러움', 어색한자리: '', 또렷함: '또렷함', 판정: 크기[n] === 본보기.나쁨크기 ? '불합격' : '통과', 까닭: '좋다' }));
    return { init: { model: 'gemini-4-neon-medium' }, result: { status: 'SUCCESS', structured_output: { 결과 } }, 닫기: async () => false };
  };
  fs.writeFileSync(agy설정, JSON.stringify({ useG1Credits: true }));
  const 막힘 = await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정, 본보기, 덧deps: { runAgy, 계정: 기본계정 } });
  assert.equal(받은.length, 0, 'agy를 부르지 않는다');
  assert.equal(막힘.귀.모델의귀.상태, '못 들음');
  assert.match(막힘.귀.모델의귀.까닭, /G1 Credits/);
  assert.equal(귀.귀결과만들기(막힘.귀).모델의귀.갈래, '구독 설정 막힘');
  assert.equal(막힘.끝코드, 2);
  assert.ok(막힘.귀.줄[0].값.빠르기 > 0, '기계 값은 나온다');
  // 열리면
  fs.writeFileSync(agy설정, '{}');
  const 짓은 = 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) });
  const r = await 재어(t, 짓은, { 설정, 본보기, 덧deps: { runAgy, 계정: 기본계정 } });
  assert.equal(r.귀.모델의귀.상태, '들음');
  assert.equal(r.귀.줄[0].판정, '통과');
  assert.equal(받은.length, 1);
  assert.deepEqual(받은[0].names, ['clip_1.wav', 'clip_2.wav', 'clip_3.wav', 'clip_4.wav'], '대상 하나 + 본보기 셋, 이름은 가린다');
  assert.equal(받은[0].지시, 귀.귀지시문({ names: 받은[0].names, 기준섞임: true }));
  assert.deepEqual(받은[0].스키마, JSON.parse(JSON.stringify(귀.귀답틀)));
  assert.doesNotMatch(받은[0].지시, /오늘 저녁|시험편|C1|귀-|본보기|g1|b1/, '원고 · 편 이름 · 줄 이름 · 본보기 표시를 싣지 않는다');
  assert.equal(받은[0].args[받은[0].args.indexOf('--model') + 1], 'gemini-4-neon-medium');
  assert.ok(받은[0].args.includes('--sandbox'));
  assert.equal(fs.existsSync(받은[0].cwd), false, '방을 지운다');
  assert.equal(r.귀.모델의귀.agy호출, 1);
  assert.deepEqual(본보기.받은.at(-1), { 칸: '말소리', 단계: '최종본에서 자른 소리', 편표식: 본보기.편표식(짓은.편), 소금: 본보기.편표식(짓은.편), 좋음: 2, 나쁨: 1 });
});

test('agy 없음 · 기한 넘김 · 본보기 없음 — 기계 값은 나오고, 편은 「모델의 귀 못 들음」 · 끝 코드 2, 줄은 못 들음, 맨 위에 모델의 귀가 듣지 못했다고 적는다', async (t) => {
  const 설정 = 설정짓기(t, (s) => { 귀켬(s); 빠르기걸림(s, 100, '확인'); });
  const 없음 = 듣기짓기(글넷, { 오류: 'agy 실행 실패: spawn agy ENOENT' });
  const r = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 듣기: 없음, 본보기: 본보기짓기(t) });
  assert.equal(없음.받은.length, 1, '부르기 실패는 다시 부르지 않는다');
  assert.deepEqual([r.귀.상태, r.귀.모델의귀.상태, r.끝코드], ['모델의 귀 못 들음', '못 들음', 2]);
  assert.ok(r.귀.줄.every((z) => z.판정 === '못 들음' && z.값.빠르기 > 0 && z.값.크기차 !== null));
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.equal(결과.모델의귀.갈래, 'agy 없음');
  const 보고 = 귀.보고고치기('# 마감 보고\n\n본문\n', 결과);
  assert.match(보고.split('\n')[1], new RegExp(`^귀 — ${귀.못들음글}\\. 먼저 들어 보실 자리 없음 ${귀.맨위표식.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  // 기계 걸림이 있으면 못 들어도 끝 코드 1
  const 걸림 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, (s) => { 귀켬(s); 빠르기걸림(s, 3); }), 듣기: 듣기짓기(글넷, { 오류: 'quota exhausted' }), 본보기: 본보기짓기(t) });
  assert.deepEqual([걸림.끝코드, 걸림.귀.줄[0].판정], [1, '걸림']);
  assert.equal(귀.귀결과만들기(걸림.귀).모델의귀.갈래, '몫 · 로그인');
  // 기한 — 첫 묶음을 듣는 동안 기한이 지나면 둘째 묶음부터 못 들음
  let 시계 = 1_000;
  const 늦은 = 듣기짓기(글넷, { 뒤: () => { 시계 += 10_000_000; } });
  const r2 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 듣기: 늦은, 본보기: 본보기짓기(t), 덧deps: { 지금: () => 시계 } });
  assert.equal(늦은.받은.length, 1);
  assert.deepEqual([r2.귀.모델의귀.상태, r2.귀.상태, r2.끝코드], ['기한 넘김', '모델의 귀 못 들음', 2]);
  assert.match(r2.귀.모델의귀.까닭, /기한 900초를 넘겼다/);
  assert.deepEqual(r2.귀.줄.map((z) => z.판정), ['통과', '통과', '못 들음', '통과'], '들은 첫 묶음(긴 줄 셋)은 그대로 쓰고 셋째 줄만 못 들음');
  // 본보기 없음 — 창고가 모자라면 듣지 않는다
  const 안부름 = 듣기짓기(글넷);
  const r3 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 듣기: 안부름, 본보기: 본보기짓기(t, { ok: false }) });
  assert.deepEqual([r3.귀.모델의귀.상태, r3.귀.모델의귀.까닭, r3.끝코드, 안부름.받은.length], ['본보기 없음', '말소리 칸에 본보기가 모자란다', 2, 0]);
  const r4 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 듣기: 안부름, 본보기: { 편표식: () => 'x' } });
  assert.match(r4.귀.모델의귀.까닭, /본보기 창고 도구가 없다/);
  // --귀없이 · 설정 끔은 막힌 것이 아니다(끝 코드 0, 편 상태 잼) — 맨 위에는 듣지 않았다고 적는다
  const r5 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 듣기: 안부름, 본보기: 본보기짓기(t), 귀없이: true });
  assert.deepEqual([r5.귀.모델의귀.상태, r5.귀.상태, r5.끝코드, 안부름.받은.length], ['귀없이', '잼', 0, 0]);
  const r6 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }));
  assert.deepEqual([r6.귀.모델의귀.상태, r6.귀.상태, r6.끝코드], ['끔', '잼', 0]);
  assert.ok(r6.귀.줄.every((z) => z.판정 === '통과'), '끈 귀는 줄을 못 들음으로 두지 않는다');
  assert.match(귀.보고고치기('# 보고\n', 귀.귀결과만들기(r6.귀)), new RegExp(귀.못들음글));
});

/* ───────── 싣기 · 다시 회차 ───────── */

test('싣기 — 판/귀.json으로 귀결과.json을 쓰고 보고.md에 제 절과 맨 위 한 줄만 쓰며, 결과.json은 한 글자도 바꾸지 않고, 귀결과에는 들린 말 · 원고 글 · 모델 까닭 · 경로가 없다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 검수 = path.dirname(지금판(짓은.편));
  fs.mkdirSync(검수, { recursive: true });
  const 결과글 = '{"판": 3,\r\n  "컷": [ {"컷":"C1","판정":"그대로"} ],   "요약": "손대지 않을 글"}';
  fs.writeFileSync(path.join(검수, '결과.json'), 결과글);
  fs.writeFileSync(path.join(검수, '보고.md'), '# 마감 관문 보고\n\n## 컷별\n\n- C1 그대로\n');
  const A = 이름넷[0];
  const 듣기 = 듣기짓기(글넷, { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함', 어색한자리: '끝' } : {}) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, (s) => { 귀켬(s); 빠르기걸림(s, 4.8); }), 듣기, 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  assert.ok(fs.existsSync(path.join(지금판(짓은.편), '귀.json')));
  assert.equal(귀.싣기(path.join(검수, '판')).끝코드, 0, '판 폴더를 줘도 된다');
  const 첫보고 = fs.readFileSync(path.join(검수, '보고.md'), 'utf8');
  const s = 귀.싣기(검수);
  assert.equal(s.끝코드, 0);
  assert.equal(fs.readFileSync(path.join(검수, '결과.json'), 'utf8'), 결과글, '결과.json은 그대로');
  assert.equal(fs.readFileSync(path.join(검수, '보고.md'), 'utf8'), 첫보고, '여러 번 돌려도 한 벌');
  const 귀결과글 = fs.readFileSync(path.join(검수, '귀결과.json'), 'utf8');
  const 귀결과 = JSON.parse(귀결과글);
  for (const 글 of 글넷) { assert.ok(!귀결과글.includes(글), `원고 · 들린 글 「${글}」을 싣지 않는다`); assert.ok(!귀결과글.includes(정리글(글))); }
  assert.ok(!귀결과글.includes('모델이 적은 까닭 글') && !귀결과글.includes('끝이 올라간다'));
  assert.ok(!귀결과글.includes(os.tmpdir()) && !귀결과글.includes(짓은.편) && !/[A-Za-z]:[\\/]/.test(귀결과글), '경로를 싣지 않는다');
  assert.deepEqual(Object.keys(귀결과).sort(), ['도구', '먼저들어보실자리', '모델의귀', '받아쓰기', '상태', '수', '정렬', '줄', '줄얻은길', '최종', '판'].sort());
  assert.deepEqual(귀결과.최종, { 이름: '최종.mp4', 지문: r.귀.최종.지문 });
  assert.equal(귀결과.줄.find((z) => z.이름 === A).판정, '걸림', '빠르기 5 > 4.8 걸림이 모델 확인보다 세다');
  assert.deepEqual(귀결과.줄.find((z) => z.이름 === A).출처, ['기계', '모델']);
  assert.match(첫보고, /^# 마감 관문 보고\n귀 — /);
  assert.match(첫보고, /## 컷별\n\n- C1 그대로\n/);
  assert.equal(첫보고.split(귀.절시작).length, 2);
  // 귀.json이 없으면 3
  const 빈 = 임시(t);
  assert.equal(귀.싣기(빈).끝코드, 3);
  assert.equal(fs.existsSync(path.join(빈, '귀결과.json')), false);
  // 보고.md가 없으면 귀결과만 쓴다
  fs.rmSync(path.join(검수, '보고.md'));
  assert.equal(귀.싣기(검수).보고씀, false);
  assert.equal(fs.existsSync(path.join(검수, '보고.md')), false);
});

test('보고.md — 제 절(표식 사이)과 맨 위 한 줄만 다시 쓰고 다른 글은 그대로, 여러 번 돌려도 한 벌', () => {
  const 원래 = '# 마감 관문 보고\n\n## 컷별\n\n| 컷 | 판정 |\n|---|---|\n| C1 | 그대로 |\n\n## 맺음\n\n끝.\n';
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 모델의귀: { 상태: '들음', 갈래: '들음', agy호출: 2, 들은줄: 4, 안들은줄: 0 }, 수: { 줄: 4, 걸림: 1, 다시재지못함: 0, 확인: 1, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 1 },
    줄: [{ 이름: '귀-C1-abcdef-1', 컷: 'C1', 초: [1, 2.6], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 값: { 빠르기: 6.2 }, 세기: { 빠르기: '걸림' }, 고칠곳: ['그 줄의 목소리'], 고칠법: ['새로 읽힌다'] },
      { 이름: '귀-C2-123456-1', 컷: 'C2', 초: [6, 7.2], 판정: '확인', 출처: ['모델'], 갈래: ['억양'], 값: {}, 세기: {}, 고칠곳: [], 고칠법: [] }],
    먼저들어보실자리: [{ 이름: '귀-C2-123456-1', 컷: 'C2', 초: [6, 7.2], 갈래: ['억양'], 판정: '확인' }] };
  const 한번 = 귀.보고고치기(원래, 결과);
  assert.equal(귀.보고고치기(한번, 결과), 한번);
  const 걷기 = (글) => { const 줄 = 글.split('\n').filter((l) => !l.includes(귀.맨위표식)).join('\n'); return `${줄.slice(0, 줄.indexOf(`\n\n${귀.절시작}`))}\n`; };
  assert.equal(걷기(한번), 원래, '표식 밖의 글은 그대로');
  assert.match(한번.split('\n')[1], /^귀 — 먼저 들어 보실 자리 1곳: 6\.0초 C2 억양 <!-- 마감귀 맨위 -->$/);
  assert.match(한번, /\| 귀-C1-abcdef-1 \| C1 \| 1\.0초 \| 걸림 \| 빠르기 \| 빠르기 6\.2 \| 그 줄의 목소리 \| 새로 읽힌다 \|/);
  // 수가 바뀌면 옛 절을 갈아 끼운다
  const 바뀐 = 귀.보고고치기(한번, { ...결과, 줄: [], 먼저들어보실자리: [], 수: { ...결과.수, 걸림: 0, 확인: 0, 먼저들어보실자리: 0 } });
  assert.equal(바뀐.split(귀.절시작).length, 2);
  assert.equal(바뀐.split(귀.맨위표식).length, 2);
  assert.match(바뀐, /걸리거나 확인인 줄이 없다/);
  assert.equal(걷기(바뀐), 원래);
  // 제목이 없는 보고는 맨 위에 한 줄과 빈 줄
  const 제목없음 = 귀.보고고치기('그냥 글\n', 결과);
  assert.match(제목없음, /^귀 — .*\n\n그냥 글\n\n<!-- 마감귀 절 시작 -->/);
  assert.equal(귀.보고고치기(제목없음, 결과), 제목없음);
});

test('다시 회차 — 앞 회차 모델 확인 줄은 먼저 다시 듣고, 다시 듣지 못하면 「확인(다시 듣지 못함)」으로 남고, 다시 들어 풀리면 빠지며, 다시 걸리면 확인 청취 없이 확인, 이름이 바뀐 줄은 아무도 다시 듣지 못한 컷에서만 잇는다', async (t) => {
  const 컷셋 = [{ cut: 'C1', t: 0, dur: 4.5 }, { cut: 'C2', t: 4.5, dur: 3 }, { cut: 'C3', t: 7.5, dur: 4.5 }];
  const 줄들 = [
    { 컷: 'C1', 글: '오늘 저녁 뭐 먹을까', 시작: 0.8, 끝: 2.2 },
    { 컷: 'C1', 글: '김치찌개 어때요', 시작: 2.8, 끝: 4.0, 들림: false },
    { 컷: 'C2', 글: '좋아 바로 가자', 시작: 5.0, 끝: 6.2 },
    { 컷: 'C3', 글: '내일은 비가 온대요', 시작: 8.0, 끝: 9.4, 들림: false },
  ];
  const [A, B, E, F] = 줄들.map((z) => 줄이름(z.컷, z.글));
  const 옛C3 = 줄이름('C3', '예전 셋째 컷 대사');
  const 옛C2 = 줄이름('C2', '예전 둘째 컷 대사');
  const 앞 = [
    { 이름: A, 컷: 'C1', 초: [0.8, 2.2], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] },
    { 이름: B, 컷: 'C1', 초: [2.8, 4.0], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] },
    { 이름: 옛C3, 컷: 'C3', 초: [8, 9.2], 판정: '확인', 출처: ['모델'], 갈래: ['말투'] },
    { 이름: 옛C2, 컷: 'C2', 초: [5, 6], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] },
    { 이름: E, 컷: 'C2', 초: [5, 6.2], 판정: '확인', 출처: ['기계'], 갈래: ['빠르기'] },
  ];
  const 짓은 = 편짓기(t, { 줄들, 컷표: 원고표(줄들, 컷셋), 길이초: 12 });
  앞회차쓰기(짓은.편, 앞);
  const 듣기 = 듣기짓기(줄들.map((z) => z.글));
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  assert.deepEqual(듣기.대상들()[0], [A, E], '앞 회차 확인 줄이 먼저');
  assert.equal(줄찾기(r, A).판정, '통과', '다시 들어 풀린 줄');
  assert.deepEqual([줄찾기(r, B).판정, 줄찾기(r, B).출처, 줄찾기(r, B).갈래], ['확인(다시 듣지 못함)', ['모델'], ['억양']]);
  assert.equal(줄찾기(r, F).판정, '구간 못 맞춤');
  const 이은 = r.귀.줄.filter((z) => z.이어옴);
  assert.deepEqual(이은.map((z) => [z.이름, z.컷, z.판정, z.갈래]), [[옛C3, 'C3', '확인(다시 듣지 못함)', ['말투']]], 'C2는 E를 다시 들어 옛 이름을 잇지 않는다');
  assert.equal(r.귀.수.다시듣지못함, 2);
  assert.equal(r.귀.수.줄, 4, '이어온 줄은 줄 수에 넣지 않는다');
  assert.equal(r.끝코드, 0);
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.deepEqual(결과.줄.map((z) => z.이름).sort(), [B, 옛C3].sort(), '풀린 줄은 빠진다');
  assert.deepEqual(결과.먼저들어보실자리.map((z) => z.판정), ['확인(다시 듣지 못함)', '확인(다시 듣지 못함)']);
  // 다시 걸리면 — 앞 회차가 첫 들음이라 확인 청취 없이 확인
  const 짓은2 = 편짓기(t, { 줄들, 컷표: 원고표(줄들, 컷셋), 길이초: 12 });
  앞회차쓰기(짓은2.편, 앞);
  const 듣기2 = 듣기짓기(줄들.map((z) => z.글), { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함' } : {}) });
  const r2 = await 재어(t, 짓은2, { 설정: 설정짓기(t, 귀켬), 듣기: 듣기2, 본보기: 본보기짓기(t), 출력: 지금판(짓은2.편) });
  assert.deepEqual(듣기2.받은.map((b) => b.salt), [''], '확인 청취를 하지 않는다');
  assert.deepEqual([줄찾기(r2, A).판정, 줄찾기(r2, A).모델.앞회차와함께, 줄찾기(r2, A).모델.들은횟수], ['확인', true, 1]);
  assert.equal(r2.귀.줄.find((z) => z.이름 === A).모델.결과, '확인');
  // 지금 쓰는 검수 폴더와 그 뒤 폴더의 귀결과는 앞 회차가 아니다
  앞회차쓰기(짓은2.편, [{ 이름: E, 컷: 'C2', 판정: '확인', 출처: ['모델'], 갈래: ['억양'] }], '마감_20261206-0000');
  assert.equal(귀.앞귀결과찾기(짓은2.편, path.dirname(지금판(짓은2.편))).폴더, '마감_20261201-0900');
  assert.equal(귀.앞귀결과찾기(짓은2.편).폴더, '마감_20261206-0000');
});

test('다시 재지 못한 걸림 — 앞 회차에 걸림이던 줄이 이번에 구간을 못 맞추면 「걸림(다시 재지 못함)」으로 남아 끝 코드 1이고(이름이 바뀌었으면 그 컷의 못 맞춘 줄로), 앞 회차의 고칠 법을 잇는다', async (t) => {
  const 컷셋 = [{ cut: 'C1', t: 0, dur: 4.5 }, { cut: 'C2', t: 4.5, dur: 3 }, { cut: 'C3', t: 7.5, dur: 4.5 }];
  const 줄들 = [
    { 컷: 'C1', 글: '오늘 저녁 뭐 먹을까', 시작: 0.8, 끝: 2.2 },
    { 컷: 'C1', 글: '김치찌개 어때요', 시작: 2.8, 끝: 4.0, 들림: false },
    { 컷: 'C2', 글: '좋아 바로 가자', 시작: 5.0, 끝: 6.2 },
    { 컷: 'C3', 글: '내일은 비가 온대요', 시작: 8.0, 끝: 9.4, 들림: false },
  ];
  const [A, B, , F] = 줄들.map((z) => 줄이름(z.컷, z.글));
  const 옛C3 = 줄이름('C3', '고치기 전 셋째 컷 대사');
  const 짓은 = 편짓기(t, { 줄들, 컷표: 원고표(줄들, 컷셋), 길이초: 12 });
  앞회차쓰기(짓은.편, [
    { 이름: B, 컷: 'C1', 초: [2.8, 4], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 고칠곳: ['그 줄의 목소리'], 고칠법: ['앞 회차의 고칠 법'] },
    { 이름: 옛C3, 컷: 'C3', 초: [8, 9.2], 판정: '걸림', 출처: ['기계'], 갈래: ['묻힘'], 고칠곳: ['섞음'], 고칠법: ['곡을 낮춘다'] },
    { 이름: A, 컷: 'C1', 초: [0.8, 2.2], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'] },
  ]);
  const r = await 재어(t, 짓은, { 출력: 지금판(짓은.편) });
  assert.deepEqual([줄찾기(r, B).판정, 줄찾기(r, B).출처, 줄찾기(r, B).갈래], ['걸림(다시 재지 못함)', ['기계'], ['빠르기']]);
  assert.deepEqual([줄찾기(r, F).판정, 줄찾기(r, F).이어온이름, 줄찾기(r, F).갈래], ['걸림(다시 재지 못함)', 옛C3, ['묻힘']]);
  assert.equal(줄찾기(r, A).판정, '통과', '다시 재어 문턱 안이면 풀린다(설정 첫 값은 보이기만)');
  assert.equal(r.귀.수.다시재지못함, 2);
  assert.equal(r.끝코드, 1);
  const 결과 = 귀.귀결과만들기(r.귀);
  const b = 결과.줄.find((z) => z.이름 === B);
  assert.deepEqual([b.고칠곳, b.고칠법, b.초], [['그 줄의 목소리'], ['앞 회차의 고칠 법'], [null, null]]);
  assert.deepEqual(결과.줄.find((z) => z.이름 === F).고칠법, ['곡을 낮춘다']);
  assert.ok(!결과.먼저들어보실자리.some((z) => z.이름 === B), '걸림은 먼저 들어 보실 자리가 아니라 고칠 표에');
});

test('컷 붙이기 — 컷 이름이 없는 줄(--줄 · 받아쓰기)은 구간의 가운데가 든 컷에 붙고, 컷표가 없으면 컷 없이 낸다', async (t) => {
  const 컷셋 = [{ cut: 'C1', t: 0, dur: 4 }, { cut: 'C2', t: 4, dur: 4 }, { cut: 'C3', t: 8, dur: 4 }];
  const 줄들 = [
    { 글: '오늘 저녁 뭐 먹을까', 시작: 2.8, 끝: 4.6 },
    { 글: '김치찌개 어때요', 시작: 7.4, 끝: 9.0 },
    { 글: '좋아 바로 가자', 시작: 9.6, 끝: 10.8 },
  ];
  const 줄파일 = path.join(임시(t), '줄.txt');
  fs.writeFileSync(줄파일, 줄들.map((z) => z.글).join('\n'));
  const r = await 재어(t, 편짓기(t, { 줄들, 컷표: { detail: 컷셋 }, 길이초: 12 }), { 줄파일 });
  assert.deepEqual(r.귀.줄.map((z) => z.컷), ['C1', 'C3', 'C3'], '2.8~4.6초는 가운데 3.7초라 C1, 7.4~9.0초는 가운데 8.2초라 C3');
  assert.deepEqual(r.귀.줄.map((z) => z.이름), [줄이름('C1', 줄들[0].글), 줄이름('C3', 줄들[1].글), 줄이름('C3', 줄들[2].글)]);
  // seq의 시작 초로도 컷 구간을 안다(영상관문판.py 컷시간과 같은 셈)
  assert.deepEqual(귀.컷구간들({ seq: [['C1', 0], ['C2', 4]], detail: [{ cut: 'C1' }, { cut: 'C2' }], end: 9 }), [{ 컷: 'C1', 시작: 0, 끝: 4 }, { 컷: 'C2', 시작: 4, 끝: 9 }]);
  // 컷표가 없으면
  const r2 = await 재어(t, 편짓기(t, { 줄들, 길이초: 12 }), { 줄파일 });
  assert.deepEqual([r2.귀.컷표, r2.귀.줄.map((z) => z.컷)], [false, [null, null, null]]);
  assert.ok(r2.귀.줄.every((z) => /^귀-컷없음-/.test(z.이름)));
});

test('고칠 법 — 걸림 줄에는 설정 파일의 고칠 곳 · 고칠 법이 붙고(확인 줄에는 붙지 않는다), 편 하나의 빠르기(귀-편-빠르기)도 같은 길로 건다', async (t) => {
  // 빠르기(음절/초): 오늘 저녁 뭐 먹을까 5.0 · 김치찌개 어때요 5.83 · 좋아 바로 가자 5.0 · 내일은 비가 온대요 5.71 → 가운데 5.36
  const 설정 = 설정짓기(t, (s) => {
    빠르기걸림(s, 5.5);
    s.기계값.빠르기.고칠곳 = '시험 고칠 곳';
    s.기계값.빠르기.고칠법 = '시험 고칠 법 — 그 줄을 새로 읽힌다';
    s.기계값.대역 = { ...s.기계값.대역, 세기: '확인', 문턱: { 아래: 0, 위: null } };
    s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 5.5, 위: null }, 고칠법: '시험 편 고칠 법' };
  });
  const r = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정 });
  assert.deepEqual(r.귀.줄.map((z) => z.판정), ['확인', '걸림', '확인', '걸림']);
  assert.equal(r.끝코드, 1);
  const 결과 = 귀.귀결과만들기(r.귀);
  const b = 결과.줄.find((z) => z.이름 === 이름넷[1]);
  assert.equal(b.값.빠르기, 5.83);
  assert.deepEqual(b.세기, { 빠르기: '걸림', 대역: '확인' });
  assert.deepEqual(b.고칠곳, ['시험 고칠 곳', JSON.parse(기본설정글).기계값.대역.고칠곳]);
  assert.deepEqual(b.고칠법, ['시험 고칠 법 — 그 줄을 새로 읽힌다', JSON.parse(기본설정글).기계값.대역.고칠법], '걸림 줄에는 걸린 항목들의 고칠 법');
  const a = 결과.줄.find((z) => z.이름 === 이름넷[0]);
  assert.deepEqual([a.판정, a.고칠곳, a.고칠법], ['확인', [], []], '확인만 걸린 줄에는 고칠 법을 붙이지 않는다(먼저 들어 보실 자리로)');
  assert.ok(결과.먼저들어보실자리.some((z) => z.이름 === 이름넷[0]));
  // 편 하나의 빠르기
  assert.deepEqual([r.귀.편.이름, r.귀.편.판정, r.귀.편.갈래], [귀.편줄이름, '걸림', ['편 빠르기']]);
  가까움(r.귀.편.값.편빠르기, 5.355, 0.006, '줄 빠르기의 가운데값');
  const 편줄 = 결과.줄.find((z) => z.이름 === 귀.편줄이름);
  assert.deepEqual([편줄.컷, 편줄.고칠법], [null, ['시험 편 고칠 법']]);
  assert.equal(r.귀.수.걸림, 3);
});

test('문턱의 컨셉 — 항목에 컨셉 목록이 있으면 그 컨셉의 편에만 걸고, 다른 컨셉이거나 컨셉을 모르는 편은 그 항목을 숫자만 보이고 알리며, 컨셉이 없는 항목은 모든 편에 건다', async (t) => {
  // 빠르기(음절/초) 5.0 · 5.83 · 5.0 · 5.71 → 편 가운데 5.36. 줄 빠르기에는 컨셉이 없고 편 빠르기는 「감동」에서만 잰 문턱이다
  const 설정 = 설정짓기(t, (s) => {
    빠르기걸림(s, 5.5);
    s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 5.5, 위: null }, 컨셉: [' 감동 '] };
  });
  const 재 = (컨셉) => 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: { ...원고표(줄넷), ...(컨셉 ? { 컨셉 } : {}) } }), { 설정 });
  const 맞 = await 재(' 감동 ');
  assert.deepEqual([맞.귀.편.판정, 맞.귀.편.갈래, 맞.귀.편.보인.편빠르기.세기], ['걸림', ['편 빠르기'], '걸림']);
  assert.deepEqual(맞.귀.쓴문턱.편빠르기, { 문턱: { 아래: 5.5, 위: null }, 세기: '걸림', 컨셉: ['감동'] });
  assert.deepEqual(Object.keys(맞.귀.쓴문턱.빠르기).sort(), ['문턱', '세기'], '컨셉이 없는 항목의 쓴 문턱에는 컨셉 칸이 없다');
  assert.ok(!맞.귀.경고.some((s) => /문턱을 잰 컨셉/.test(s)));
  assert.equal(맞.끝코드, 1);
  for (const 컨셉 of ['코믹', null]) {
    const r = await 재(컨셉);
    assert.deepEqual([r.귀.편.판정, r.귀.편.걸린항목, r.귀.편.보인.편빠르기.세기], ['통과', [], '보이기만'], `컨셉 ${컨셉}`);
    가까움(r.귀.편.값.편빠르기, 5.355, 0.006, '숫자는 그대로 보인다');
    assert.ok(r.귀.경고.includes(`편빠르기: 문턱을 잰 컨셉(감동)의 편이 아니라 숫자만 보였다(이 편의 컨셉 ${컨셉 || '모름'})`), r.귀.경고.join(' / '));
    assert.deepEqual(r.귀.줄.map((z) => z.판정), ['통과', '걸림', '통과', '걸림'], '컨셉이 없는 항목은 그대로 건다');
    assert.equal(r.귀.수.걸림, 2);
  }
  // 보이기만 · 끔인 항목은 컨셉이 적혀 있어도 알리지 않는다(걸 문턱이 없다)
  const 조용 = 설정짓기(t, (s) => { s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '보이기만', 컨셉: ['감동'] }; });
  const q = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: { ...원고표(줄넷), 컨셉: '코믹' } }), { 설정: 조용 });
  assert.ok(!q.귀.경고.some((s) => /문턱을 잰 컨셉/.test(s)));
  // 설정 꼴 — 컨셉은 이름의 목록이다
  for (const 틀린컨셉 of ['감동', [''], [3]]) {
    const 틀린 = path.join(임시(t), '틀린.json');
    const j = JSON.parse(기본설정글); j.기계값.편빠르기.컨셉 = 틀린컨셉;
    fs.writeFileSync(틀린, JSON.stringify(j));
    assert.throws(() => 귀.설정읽기(틀린), /기계값\.편빠르기의 컨셉은 컨셉 이름의 목록이다/);
  }
});

test('최종본검사 낱말 파일 — <영상>.words.json · final-asr.json의 원본 지문이 최종본과 맞을 때만 받아쓰기 대신 쓰고, 다르면 로컬 받아쓰기를 돌린다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 지문 = sha(fs.readFileSync(짓은.영상));
  const 낱말 = 줄넷.flatMap((z) => 낱말짓기(z.글, z.시작, z.끝)).map(([w, s, e]) => ({ word: w, start: s, end: e }));
  const 낱말파일 = path.join(짓은.편, '최종.words.json');
  fs.writeFileSync(낱말파일, JSON.stringify({ source_sha256: '다른 지문', words: 낱말 }));
  const r1 = await 재어(t, 짓은);
  assert.equal(r1.귀.받아쓰기.길, '로컬 받아쓰기');
  assert.equal(짓은.기록.받아쓰기.length, 1);
  assert.deepEqual(Object.keys(짓은.기록.받아쓰기[0]).sort(), ['모델', '소리', '시간Ms', '언어']);
  assert.deepEqual([짓은.기록.받아쓰기[0].모델, 짓은.기록.받아쓰기[0].언어], ['large-v3-turbo', 'ko']);
  fs.writeFileSync(낱말파일, JSON.stringify({ source_sha256: 지문, words: 낱말 }));
  const r2 = await 재어(t, 짓은);
  assert.equal(r2.귀.받아쓰기.길, '최종본검사 낱말 파일');
  assert.equal(짓은.기록.받아쓰기.length, 1, '받아쓰기를 다시 부르지 않는다');
  assert.ok(r2.귀.줄.every((z) => z.구간길 === '정렬기' && z.값.닮음 === 1));
  fs.rmSync(낱말파일);
  fs.writeFileSync(path.join(짓은.편, 'final-asr.json'), JSON.stringify({ 옛판: { source_sha256: '옛 지문', words: [] }, 지금판: { source_sha256: 지문, segments: [{ text: '모두', words: 낱말 }] } }));
  const 찾음 = 귀.낱말파일찾기(짓은.영상, 지문);
  assert.equal(찾음.파일, 'final-asr.json');
  assert.equal(찾음.낱말.length, 낱말.length);
  assert.equal(귀.낱말파일찾기(짓은.영상, '또 다른 지문'), null);
});

test('명령 — 싣기는 검수 폴더를 받아 귀결과.json을 쓰고, 판/귀.json이 없으면 3', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  await 재어(t, 짓은, { 출력: 지금판(짓은.편) });
  const 검수 = path.dirname(지금판(짓은.편));
  const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), '싣기', 검수], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /귀결과\.json을 썼다 — 상태 잼 · 걸림 0 · 먼저 들어 보실 자리 0 · 보고\.md가 없어 귀 절은 쓰지 않았다/);
  assert.ok(fs.existsSync(path.join(검수, '귀결과.json')));
  const 없음 = spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), '싣기', 임시(t)], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(없음.status, 3);
  assert.match(없음.stderr, /판\/귀\.json이 없다/);
});

test('컷표와 컨셉 — --컷표로 준 표가 <편>/컷표.json보다 먼저이고(못 읽으면 다른 표로 재지 않고 멈춘다), 편의 컨셉을 본보기 고르기에 넘긴다(컨셉이 없으면 넘기지 않는다)', async (t) => {
  // 편 폴더의 컷표.json에는 원고가 없고, 따로 준 표에만 원고와 컨셉이 있다
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: { detail: 컷둘 } });
  const 다른표 = path.join(임시(t, '마감귀-표-'), '컷표_고친판.json');
  fs.writeFileSync(다른표, JSON.stringify({ ...원고표(줄넷), 컨셉: ' 코믹 ' }));
  const 설정 = 설정짓기(t, 귀켬);
  const 본보기 = 본보기짓기(t);
  const 듣기 = 듣기짓기(글넷);
  const 재 = (컷표파일) => 귀.재기({ 편: 짓은.편, 영상: 짓은.영상, 설정파일: 설정, 컷표파일, 캐시: 임시(t, '마감귀-캐시-'), deps: { ...짓은.deps, 본보기, 듣기: 듣기.fn } });
  const r = await 재(다른표);
  assert.equal(r.귀.줄얻은길, '원고', '준 표의 원고로 줄을 얻는다');
  assert.equal(r.귀.줄.length, 4);
  assert.equal(r.귀.모델의귀.상태, '들음');
  assert.equal(본보기.받은.at(-1).컨셉, '코믹', '편의 컨셉을 다듬어 넘긴다');
  // 준 표를 못 읽으면 <편>/컷표.json으로 내려가지 않는다
  const 없는표 = path.join(임시(t, '마감귀-표-'), '없는표.json');
  await assert.rejects(재(없는표), /--컷표로 준 컷표를 못 읽었다: 없는표\.json/);
  // 컨셉이 없는 표는 컨셉을 넘기지 않는다(창고가 「공통」으로 표시한 것만 고른다)
  await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정, 본보기, 듣기 });
  assert.ok(!('컨셉' in 본보기.받은.at(-1)));
  // 명령 — 못 읽는 표는 끝 코드 3
  const 명령 = spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), 짓은.편, '--영상', 짓은.영상, '--귀없이', '--컷표', 없는표], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(명령.status, 3);
  assert.match(명령.stderr, /--컷표로 준 컷표를 못 읽었다/);
});

test('나쁜 본보기 조건 — 설정의 나쁜본보기갈래(흠갈래 목록)와 나쁜본보기만든것(일부러 만든 줄만 · 실제 지적본만)을 본보기 고르기의 나쁨조건으로 넘기고, 둘 다 비면 조건을 넘기지 않으며, 참 · 거짓이 아닌 값은 설정을 못 읽는다', async (t) => {
  const 재 = async (고침) => {
    const 본보기 = 본보기짓기(t);
    await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, (s) => { 귀켬(s); 고침(s); }), 본보기, 듣기: 듣기짓기(글넷) });
    return 본보기.받은.at(-1);
  };
  assert.ok(!('나쁨조건' in await 재(() => {})), '둘 다 비면 조건 없이 고른다');
  assert.deepEqual((await 재((s) => { s.모델의귀.나쁜본보기갈래 = ['깨짐']; })).나쁨조건, { 흠갈래: ['깨짐'] });
  assert.deepEqual((await 재((s) => { s.모델의귀.나쁜본보기만든것 = true; })).나쁨조건, { 만든것: true });
  assert.deepEqual((await 재((s) => { s.모델의귀.나쁜본보기갈래 = ['깨짐', '먹먹함']; s.모델의귀.나쁜본보기만든것 = false; })).나쁨조건, { 흠갈래: ['깨짐', '먹먹함'], 만든것: false });
  assert.ok(!('나쁨조건' in await 재((s) => { s.모델의귀.나쁜본보기만든것 = null; })), '비운 값은 조건이 아니다');
  for (const 틀린 of ['참', 1, []]) {
    assert.throws(() => 귀.설정읽기(설정짓기(t, (s) => { s.모델의귀.나쁜본보기만든것 = 틀린; })), /모델의귀\.나쁜본보기만든것은 참 · 거짓이거나 비운다/, JSON.stringify(틀린));
  }
});

/* ───────── 소리 파일(ffmpeg) ───────── */

// 한 주파수의 세기(Goertzel)
function 주파수세기(x, 율, f) {
  const c = 2 * Math.cos((2 * Math.PI * f) / 율);
  let s1 = 0; let s2 = 0;
  for (let i = 0; i < x.length; i += 1) { const s0 = x[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return (s1 * s1 + s2 * s2 - c * s1 * s2) / x.length;
}
const 제곱평균 = (x) => x.reduce((s, v) => s + v * v, 0) / x.length;
const 마감귀명령 = (...args) => spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), ...args], { encoding: 'utf8', timeout: 180_000 });

test('망가뜨리기 — 2~5kHz 4 · 8 · 12dB 낮춤, 10 · 20% 빠르게, 10% 느리게(음높이 지킴), 첫 0.1 · 0.2초 자름, 곡 3 · 6dB 키워 섞음을 만들고 목록.json에 단계와 흠갈래를 적는다', ffmpeg필요, (t) => {
  const d = 임시(t);
  const 줄 = path.join(d, '줄.wav');
  귀.wav쓰기(줄, 파형(48000, 2, [[0, 2]]), 48000);
  const 곡 = path.join(d, '곡.wav');
  귀.wav쓰기(곡, new Float32Array(96000).map((_, i) => 0.1 * Math.sin((2 * Math.PI * 500 * i) / 48000)), 48000);
  const 출력 = path.join(d, '망가');
  const r = 마감귀명령('망가뜨리기', 줄, '--출력', 출력, '--곡', 곡);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /망가뜨린 줄 10개와 목록\.json을 썼다/);
  const 목록글 = fs.readFileSync(path.join(출력, '목록.json'), 'utf8');
  const 목록 = JSON.parse(목록글);
  assert.deepEqual(목록.만든것.map((x) => [x.파일, x.흠갈래]), [
    ['줄__대역-4dB.wav', '먹먹함'], ['줄__대역-8dB.wav', '먹먹함'], ['줄__대역-12dB.wav', '먹먹함'],
    ['줄__빠르게10.wav', '빠르기'], ['줄__빠르게20.wav', '빠르기'], ['줄__느리게10.wav', '빠르기'],
    ['줄__앞자름0.1.wav', '잘림'], ['줄__앞자름0.2.wav', '잘림'], ['줄__곡+3dB.wav', '묻힘'], ['줄__곡+6dB.wav', '묻힘']]);
  assert.ok(목록.만든것.every((x) => x.단계));
  assert.deepEqual(목록.못만든것, []);
  assert.deepEqual([목록.원본, 목록.곡, 목록.원본지문], ['줄.wav', '곡.wav', sha(fs.readFileSync(줄))]);
  assert.ok(!목록글.includes(d), '목록에 실제 경로를 적지 않는다');
  const 길이 = (n) => 귀.wav길이(path.join(출력, n));
  가까움(길이('줄__빠르게10.wav'), 2 / 1.1, 0.03, '10% 빠르게');
  가까움(길이('줄__빠르게20.wav'), 2 / 1.2, 0.03, '20% 빠르게');
  가까움(길이('줄__느리게10.wav'), 2 / 0.9, 0.03, '10% 느리게');
  가까움(길이('줄__앞자름0.1.wav'), 1.9, 0.01);
  가까움(길이('줄__앞자름0.2.wav'), 1.8, 0.01);
  가까움(길이('줄__곡+6dB.wav'), 2, 0.01, '섞어도 줄 길이');
  const 풀어 = (f) => 귀.소리풀기(f, 16000);
  const 대역 = (x) => 귀.대역재기(x, 16000, 0, x.length);
  const 원 = 대역(풀어(줄));
  for (const g of [4, 8, 12]) 가까움(원 - 대역(풀어(path.join(출력, `줄__대역-${g}dB.wav`))), g, 1.5, `2~5kHz ${g}dB 낮춤`);
  // 느리게는 음높이를 지킨다 — 3kHz가 그대로이고 2.7kHz(음높이가 10% 내려간 자리)로 옮겨 가지 않는다
  const 느린 = 귀.소리풀기(path.join(출력, '줄__느리게10.wav'), 48000);
  assert.ok(주파수세기(느린, 48000, 3000) > 20 * 주파수세기(느린, 48000, 2700));
  // 곡을 키울수록 섞인 소리가 크다
  const [원크기, 셋, 여섯] = [풀어(줄), 풀어(path.join(출력, '줄__곡+3dB.wav')), 풀어(path.join(출력, '줄__곡+6dB.wav'))].map(제곱평균);
  assert.ok(원크기 < 셋 && 셋 < 여섯, `${원크기} ${셋} ${여섯}`);
  // 곡이 없으면 여덟 · 사용법 오류는 3
  assert.equal(귀.망가뜨리기(줄, path.join(d, '곡없이')).목록.만든것.length, 8);
  assert.equal(마감귀명령('망가뜨리기', 줄).status, 3);
});

test('소리 길 — 실제 ffmpeg로 최종본(mp4)의 소리를 풀어 재고, 줄마다 앞뒤를 붙인 구간을 48kHz로 잘라 들려주며, 소리 줄기가 없는 영상은 「말 없음」', ffmpeg필요, async (t) => {
  const ff = (args) => { const r = spawnSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const wav = path.join(임시(t), '말.wav');
  귀.wav쓰기(wav, 파형(48000, 10, 줄넷.map((z) => [z.시작, z.끝])), 48000);
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=10:d=10', '-i', wav, '-shortest', '-c:v', 'mpeg4', '-c:a', 'aac', '-b:a', '192k', 짓은.영상]);
  delete 짓은.deps.풀기; // 실제 ffmpeg로 푼다
  const 잘린 = new Map();
  const 듣기 = 듣기짓기(글넷, { 뒤: (부름) => { for (const x of 부름.items.filter((y) => !y.ref)) { const b = fs.readFileSync(x.path); 잘린.set(x.id, { 율: b.readUInt32LE(24), 길이: 귀.wav길이(x.path) }); } } });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t) });
  assert.equal(r.귀.모델의귀.상태, '들음');
  for (const 줄 of r.귀.줄) {
    assert.equal(줄.판정, '통과', 줄.이름);
    assert.ok(줄.값.빠르기 > 4 && 줄.값.빠르기 < 6, `${줄.이름} 빠르기 ${줄.값.빠르기}`);
    assert.ok(줄.값.크기차 > 20, `${줄.이름} 크기차 ${줄.값.크기차}`);
    가까움(줄.값.대역, -3.5, 2.5, `${줄.이름} 대역`);
    assert.deepEqual([줄.값.첫머리잘림, 줄.값.말끝잘림, 줄.값.닮음], [0, 0, 1]);
    assert.equal(잘린.get(줄.이름).율, 48000, '모델에게는 48kHz로 잘라 들려준다');
    가까움(잘린.get(줄.이름).길이, 줄.붙인[1] - 줄.붙인[0], 0.002, '붙인 구간 그대로');
  }
  // 파일 경로로 바로 재는 함수
  const 바로 = 귀.기계값재기(짓은.영상, 줄넷.map((z, i) => ({ 이름: `줄${i}`, 글: z.글, 시작: z.시작, 끝: z.끝 })));
  assert.deepEqual(바로.map((x) => x.이름), ['줄0', '줄1', '줄2', '줄3']);
  assert.equal(바로[0].값.빠르기, 5);
  assert.ok(바로.every((x) => x.값.크기차 > 20), JSON.stringify(바로.map((x) => x.값.크기차)));
  // 소리 줄기가 없는 영상 — 원고가 없으면 말 없음(0), 컷표에 대사가 있으면 소리 없음(1)
  const 무음 = 편짓기(t, { 줄들: 줄넷 });
  ff(['-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=10:d=2', '-c:v', 'mpeg4', 무음.영상]);
  delete 무음.deps.풀기;
  assert.equal(귀.소리풀기(무음.영상).length, 0);
  const r2 = await 재어(t, 무음);
  assert.deepEqual([r2.귀.상태, r2.끝코드], ['말 없음', 0]);
  fs.writeFileSync(path.join(무음.편, '컷표.json'), JSON.stringify(원고표(줄넷)));
  const r3 = await 재어(t, 무음);
  assert.deepEqual([r3.귀.상태, r3.끝코드], ['소리 없음', 1]);
});

/* ───────── GPT 6.2 백엔드 검수(origin-261205-video-gate-b) 지적 GD1~GD12 회귀 ───────── */

const git있나 = spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;

test('GD1 — 앞 회차에 편 빠르기가 걸렸는데 이번에 정렬기가 없어 제대로 다시 재지 못하면 통과로 풀지 않고 「걸림(다시 재지 못함)」 · 끝 코드 1로 잇는다', async (t) => {
  const 설정 = 설정짓기(t, (s) => { s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 5.5, 위: null } }; });
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  앞회차쓰기(짓은.편, [{ 이름: 귀.편줄이름, 컷: null, 초: [null, null], 판정: '걸림', 출처: ['기계'], 갈래: ['편 빠르기'], 고칠곳: ['편 전체'], 고칠법: ['앞 회차 편 고칠 법'] }]);
  const r = await 재어(t, 짓은, { 설정, 출력: 지금판(짓은.편) });
  assert.equal(r.귀.정렬.길, '받아쓰기 낱말 시각');
  assert.deepEqual([r.귀.편.판정, r.귀.편.갈래, r.귀.편.출처], ['걸림(다시 재지 못함)', ['편 빠르기'], ['기계']]);
  assert.equal(r.귀.수.다시재지못함, 1);
  assert.equal(r.끝코드, 1);
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.deepEqual(결과.줄.find((z) => z.이름 === 귀.편줄이름).고칠법, ['앞 회차 편 고칠 법']);
  assert.ok(r.귀.경고.some((s) => /편 빠르기 걸림을 이번에 다시 재지 못해/.test(s)));
  // 앞 회차 걸림이 없으면 정렬기 없는 편의 편 빠르기는 숫자만(끝 코드 0)
  const 새 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  const r2 = await 재어(t, 새, { 설정 });
  assert.deepEqual([r2.귀.편.판정, r2.끝코드], ['통과', 0]);
  // 정렬기로 다시 재어 문턱 안이면 풀린다
  const 풀림 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(풀림.편, [{ 이름: 귀.편줄이름, 컷: null, 판정: '걸림', 출처: ['기계'], 갈래: ['편 빠르기'] }]);
  const r3 = await 재어(t, 풀림, { 설정: 설정짓기(t, (s) => { s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 4, 위: null } }; }), 출력: 지금판(풀림.편) });
  assert.deepEqual([r3.귀.편.판정, r3.끝코드], ['통과', 0]);
});

test('GD2 — 원고의 아라비아 숫자(2026년 · 12시 · 3개 · 5000명)와 받아 적은 한글 수 표기(이천이십육 년 · 열두 시 · 세 개 · 오천 명)를 같은 줄로 맞춘다(거꾸로도)', async (t) => {
  assert.equal(귀.고유매김수(3), '세');
  assert.equal(귀.고유매김수(12), '열두');
  assert.equal(귀.고유매김수(20), '스무');
  assert.equal(귀.수맞춤('5000명이', '참가자오천명이모였다'), '오천명이');
  assert.equal(귀.수맞춤('3개', '사과세개주세요'), '세개');
  assert.equal(귀.수맞춤('12시에', ''), '열두시에', '맞은편이 없으면 세는 말로 고른다');
  assert.equal(귀.수맞춤('12월', ''), '십이월');
  assert.equal(귀.수맞춤('5000명', '5000명'), '5000명', '맞은편도 숫자면 그대로');
  assert.equal(귀.닮음셈('사과 3개 주세요', '사과 세 개 주세요'), 1);
  const 줄들 = [{ 글: '2026년 12월 5일' }, { 글: '12시 3개' }, { 글: '참가자 5000명' }];
  const 받아쓴낱말 = [
    ['이천이십육', 1.0, 1.4], ['년', 1.4, 1.5], ['십이', 1.5, 1.8], ['월', 1.8, 1.9], ['오', 1.9, 2.0], ['일', 2.0, 2.2],
    ['열두', 3.0, 3.3], ['시', 3.3, 3.4], ['세', 3.4, 3.5], ['개', 3.5, 3.7],
    ['참가자', 5.0, 5.5], ['오천', 5.5, 5.9], ['명', 5.9, 6.1],
  ];
  const 맞춤 = 귀.구간맞추기({ 줄들, 받아쓴낱말 });
  assert.deepEqual(맞춤.map((g) => g.못맞춤), [null, null, null], JSON.stringify(맞춤));
  assert.deepEqual(맞춤.map((g) => [g.시작, g.끝]), [[1, 2.2], [3, 3.7], [5, 6.1]]);
  assert.ok(맞춤.every((g) => !g.첫낱말빠짐 && !g.끝낱말빠짐));
  // 정렬기는 원고 낱말(숫자 그대로)을 돌려주고 받아쓰기는 한글로 적어도 두 쪽 다 맞는다
  const 정렬낱말 = [['2026년', 1.0, 1.5], ['12월', 1.5, 1.9], ['5일', 1.9, 2.2], ['12시', 3.0, 3.4], ['3개', 3.4, 3.7], ['참가자', 5.0, 5.5], ['5000명', 5.5, 6.1]];
  const 정맞춤 = 귀.구간맞추기({ 줄들, 받아쓴낱말, 정렬낱말 });
  assert.deepEqual(정맞춤.map((g) => [g.못맞춤, g.길, g.시작, g.끝]), [[null, '정렬기', 1, 2.2], [null, '정렬기', 3, 3.7], [null, '정렬기', 5, 6.1]]);
  // 거꾸로 — 원고가 한글 수, 받아쓰기가 숫자
  const 거꾸로 = 귀.구간맞추기({ 줄들: [{ 글: '참가자 오천 명' }], 받아쓴낱말: [['참가자', 5, 5.5], ['5000명', 5.5, 6.1]] });
  assert.deepEqual([거꾸로[0].못맞춤, 거꾸로[0].시작, 거꾸로[0].끝], [null, 5, 6.1]);
  // 재기 — 숫자 원고 줄이 「구간 못 맞춤」으로 빠지지 않는다
  const 숫줄 = [{ 컷: 'C1', 글: '12시 3개', 들은글: '열두 시 세 개', 시작: 1, 끝: 2.2 }, { 컷: 'C2', 글: '2026년 12월 5일', 들은글: '이천이십육 년 십이 월 오 일', 시작: 6, 끝: 8 }];
  const r = await 재어(t, 편짓기(t, { 줄들: 숫줄, 컷표: 원고표(숫줄) }));
  assert.deepEqual(r.귀.줄.map((z) => [z.판정, z.못맞춤까닭 || null]), [['통과', null], ['통과', null]]);
  assert.equal(r.귀.정렬.길, '정렬기');
});

test('GD3 — 보고.md의 검수자 메모가 귀 표식을 따와도 메모를 지우지 않고, 여러 줄 「일부러」 까닭도 맨 위 한 줄로 펴서 다시 돌려도 한 벌이며, 옛 판이 갈라 쓴 맨 위 덩이도 지운다', () => {
  const 메모 = [
    '# 마감 관문 보고', '', '## 검수자 메모', '',
    `- 귀 절은 \`${귀.절시작}\` 표식으로 시작한다.`,
    '- 이 사이의 검수자 의견은 지워지면 안 된다.',
    `- 귀 절 끝은 \`${귀.절끝}\`이다.`,
    `- 맨 위 줄 끝에는 ${귀.맨위표식}`,
    '', '## 맺음', '', '끝.', '',
  ].join('\n');
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 모델의귀: { 상태: '들음', 갈래: '들음', agy호출: 1, 들은줄: 1, 안들은줄: 0 }, 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 1, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 1 },
    줄: [{ 이름: '귀-C1-abcdef-1', 컷: 'C1', 초: [1, 2], 판정: '확인', 출처: ['기계'], 갈래: ['빠르기'], 값: { 빠르기: 6 }, 세기: { 빠르기: '확인' }, 고칠곳: [], 고칠법: [], 일부러: '첫 줄 까닭\n둘째 줄 까닭' }],
    먼저들어보실자리: [{ 이름: '귀-C1-abcdef-1', 컷: 'C1', 초: [1, 2], 갈래: ['빠르기'], 판정: '확인', 일부러: '첫 줄 까닭\n둘째 줄 까닭' }] };
  const 한번 = 귀.보고고치기(메모, 결과);
  for (const l of 메모.split('\n').filter(Boolean)) assert.ok(한번.includes(l), `메모 줄이 남는다: ${l}`);
  assert.equal(귀.보고고치기(한번, 결과), 한번, '다시 돌려도 한 벌');
  assert.equal(귀.보고고치기(귀.보고고치기(한번, 결과), 결과), 한번);
  const 맨위줄 = 한번.split('\n').filter((l) => /^귀 — /.test(l));
  assert.equal(맨위줄.length, 1);
  assert.match(맨위줄[0], /일부러: 첫 줄 까닭 둘째 줄 까닭\) <!-- 마감귀 맨위 -->$/);
  assert.equal(한번.split('\n').filter((l) => l.trim() === 귀.절시작).length, 1);
  // 옛 판이 줄바꿈 까닭으로 갈라 쓴 맨 위 덩이와 절
  const 옛 = `# 마감 관문 보고\n귀 — 먼저 들어 보실 자리 1곳: 1.0초 C1 빠르기(일부러: 첫 줄 까닭\n둘째 줄 까닭) ${귀.맨위표식}\n\n## 컷별\n\n- C1 그대로\n\n${귀.절시작}\n## 귀\n옛 절\n${귀.절끝}\n`;
  const 새 = 귀.보고고치기(옛, 결과);
  assert.ok(!새.includes('\n둘째 줄 까닭)'), '갈라진 덩이의 남은 줄을 지운다');
  assert.ok(!새.includes('옛 절'));
  assert.equal(귀.보고고치기(새, 결과), 새);
  assert.match(새, /## 컷별\n\n- C1 그대로\n/);
});

test('GD4 — 캐시와 --출력의 귀.json이 공개 Git 저장소의 무시되지 않는 자리면 쓰지 않고 멈추며, 무시되는 자리(.tmp/)와 저장소 밖은 쓴다', { skip: git있나 ? false : 'git이 없다' }, async (t) => {
  const 저장소 = 임시(t, '마감귀-저장소-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  fs.writeFileSync(path.join(저장소, '.gitignore'), '.tmp/\n**/검수/**/판/\n');
  assert.throws(() => 귀.공개자리막기(path.join(저장소, '공개', '귀.json'), '귀.json'), /무시되지 않는 자리/);
  assert.throws(() => 귀.공개자리막기(path.join(저장소, '귀-캐시.json'), '캐시'), /무시되지 않는 자리/);
  귀.공개자리막기(path.join(저장소, '.tmp', '캐시', '귀-캐시.json'), '캐시');
  귀.공개자리막기(path.join(저장소, '편', '검수', '마감_1', '판', '귀.json'), '귀.json');
  귀.공개자리막기(path.join(임시(t), '아무', '귀.json'), '저장소 밖');
  // 재기 — 무시되지 않는 --출력 · 캐시는 쓰기 전에 멈춘다
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 공개출력 = path.join(저장소, '공개판');
  await assert.rejects(재어(t, 짓은, { 출력: 공개출력 }), /--출력의 귀\.json.*무시되지 않는 자리/);
  assert.equal(fs.existsSync(path.join(공개출력, '귀.json')), false);
  const 공개캐시 = path.join(저장소, '캐시');
  await assert.rejects(재어(t, 짓은, { 캐시: 공개캐시 }), /마감귀 캐시.*무시되지 않는 자리/);
  assert.equal(fs.existsSync(공개캐시), false);
  assert.equal(짓은.기록.받아쓰기.length, 0, '받아쓰기 전에 멈춘다');
  const 무시캐시 = path.join(저장소, '.tmp', '마감귀캐시');
  const 무시출력 = path.join(저장소, '.tmp', '판');
  const r = await 재어(t, 짓은, { 캐시: 무시캐시, 출력: 무시출력 });
  assert.equal(r.끝코드, 0);
  assert.ok(fs.existsSync(path.join(무시출력, '귀.json')));
  assert.ok(fs.readdirSync(무시캐시).length > 0);
  // 명령은 3
  const 옛 = console.error; console.error = () => {};
  try { assert.equal(await 귀.main([짓은.편, '--영상', 짓은.영상, '--출력', 공개출력, '--캐시', 무시캐시]), 3); } finally { console.error = 옛; }
});

test('GD5 — 원고 없는 편에서 받아쓰기를 못 하면 「못 잼」 · 끝 코드 2이고, 한 글자 대사(「네.」)는 말로 잰다(감탄음 「음」은 말 없음)', async (t) => {
  const 못함 = 편짓기(t, { 줄들: 줄넷 });
  못함.deps.받아쓰기 = async () => { throw new Error('받아쓰기 모델을 못 읽었다'); };
  const r = await 재어(t, 못함);
  assert.deepEqual([r.귀.상태, r.끝코드, r.귀.모델의귀.상태], ['못 잼', 2, '들을 줄 없음']);
  assert.match(r.귀.상태까닭.join(' '), /받아쓰기를 못 해 말을 재지 못했다\(받아쓰기 모델을 못 읽었다\)/);
  assert.match(귀.보고고치기('# 보고\n', 귀.귀결과만들기(r.귀)), /받아쓰기를 못 해 말을 재지 못했다/);
  // 받아쓰기가 토막 목록 없이 돌아와도 못 잼
  const 빈답 = 편짓기(t, { 줄들: 줄넷 });
  빈답.deps.받아쓰기 = async () => ({});
  assert.deepEqual([(await 재어(t, 빈답)).귀.상태, (await 재어(t, 빈답, { 캐시: 임시(t) })).끝코드], ['못 잼', 2]);
  // 「네.」 한 줄
  const 네 = 편짓기(t, { 줄들: [{ 컷: null, 글: '네.', 시작: 1, 끝: 1.4 }], 받아쓰기토막: [{ 글: '네.', 시작: 1, 끝: 1.4, 낱말: [['네.', 1, 1.4]] }] });
  const r2 = await 재어(t, 네);
  assert.deepEqual([r2.귀.상태, r2.귀.줄.length, r2.귀.줄[0].글, r2.끝코드], ['잼', 1, '네.', 0]);
});

test('GD6 — 빈 --자막 · --줄 파일은 컷표 원고를 0줄로 덮지 않고 오류로 멈춘다(명령은 3)', async (t) => {
  const d = 임시(t);
  const 빈줄 = path.join(d, '빈.txt'); fs.writeFileSync(빈줄, '\n# 주석만\n');
  const 빈자막 = path.join(d, '빈.srt'); fs.writeFileSync(빈자막, '');
  const 빈json = path.join(d, '빈.json'); fs.writeFileSync(빈json, '[]');
  assert.throws(() => 귀.줄얻기({ 표: 원고표(줄넷), 줄파일: 빈줄 }), /--줄로 준 파일에서 줄을 하나도 읽지 못했다/);
  assert.throws(() => 귀.줄얻기({ 표: 원고표(줄넷), 줄파일: 빈json }), /--줄로 준 파일/);
  assert.throws(() => 귀.줄얻기({ 표: 원고표(줄넷), 자막: 빈자막 }), /--자막으로 준 파일에서 줄을 하나도 읽지 못했다/);
  const 설정 = 설정짓기(t, (s) => { s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 5.5, 위: null } }; });
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  await assert.rejects(재어(t, 짓은, { 설정, 줄파일: 빈줄 }), /줄을 하나도 읽지 못했다/);
  await assert.rejects(재어(t, 짓은, { 설정, 자막: 빈자막 }), /줄을 하나도 읽지 못했다/);
  const 옛 = console.error; console.error = () => {};
  try {
    assert.equal(await 귀.main([짓은.편, '--영상', 짓은.영상, '--줄', 빈줄, '--설정', 설정]), 3);
    assert.equal(await 귀.main([짓은.편, '--영상', 짓은.영상, '--자막', 빈자막, '--설정', 설정]), 3);
  } finally { console.error = 옛; }
});

test('GD7 — 모델이 본보기만 답하고 대상 판정을 모두 빠뜨리거나, 대상 답을 받아쓰기 어긋남으로 모두 버리면 「들음」이 아니라 「못 들음」 · 끝 코드 2', async (t) => {
  const 빠짐 = 듣기짓기(글넷, { 답하기: (x) => (x.ref ? {} : null) });
  const r = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기: 빠짐, 본보기: 본보기짓기(t) });
  assert.deepEqual([r.귀.모델의귀.상태, r.귀.상태, r.끝코드, r.귀.모델의귀.들은줄수], ['못 들음', '모델의 귀 못 들음', 2, 0]);
  assert.match(r.귀.모델의귀.까닭, /판정을 하나도 얻지 못했다\(답 빠짐 4 · 받아쓰기와 어긋나 버림 0\)/);
  assert.ok(r.귀.줄.every((z) => z.판정 === '못 들음'));
  const 어긋남 = 듣기짓기(글넷, { 답하기: (x) => (x.ref ? {} : { 들린말: '전혀 상관없는 다른 말이 들렸다고 한다' }) });
  const r2 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기: 어긋남, 본보기: 본보기짓기(t) });
  assert.deepEqual([r2.귀.모델의귀.상태, r2.끝코드], ['못 들음', 2]);
  assert.match(r2.귀.모델의귀.까닭, /받아쓰기와 어긋나 버림 4/);
});

test('GD8 — 원고 끝에 물음표를 더하거나 켠 갈래 설정을 바꾸면 같은 소리여도 옛 캐시 판정을 쓰지 않고 다시 듣는다', async (t) => {
  const 캐시 = 임시(t, '마감귀-캐시-');
  const 설정 = 설정짓기(t, (s) => 귀켬(s, ['억양']));
  const 하나 = [줄넷[0]];
  const 첫 = 듣기짓기([하나[0].글]);
  const r1 = await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정, 듣기: 첫, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(r1.귀.줄[0].판정, '통과');
  const 같은 = 듣기짓기([하나[0].글]);
  await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정, 듣기: 같은, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(같은.받은.length, 0, '같은 원고 · 같은 갈래는 캐시');
  // 원고 끝에 물음표 — 줄 이름(정리글 지문)과 소리는 그대로지만 다시 듣고 말투로 건다
  const 물음 = [{ ...하나[0], 글: `${하나[0].글}?` }];
  assert.equal(줄이름('C1', 물음[0].글), 줄이름('C1', 하나[0].글));
  const 다시 = 듣기짓기([하나[0].글]);
  const r2 = await 재어(t, 편짓기(t, { 줄들: 물음, 컷표: 원고표(물음) }), { 설정, 듣기: 다시, 본보기: 본보기짓기(t), 캐시 });
  assert.ok(다시.받은.length >= 1, '물음표가 붙은 원고는 다시 듣는다');
  assert.deepEqual([r2.귀.줄[0].판정, r2.귀.줄[0].갈래, r2.귀.줄[0].모델.캐시], ['확인', ['말투'], false]);
  // 켠 갈래 설정을 바꾸면 다시 듣는다
  const 갈래바꿈 = 듣기짓기([하나[0].글]);
  await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정: 설정짓기(t, 귀켬), 듣기: 갈래바꿈, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(갈래바꿈.받은.length, 1);
  assert.notEqual(귀.갈래지문짓기({ 억양: { 세기: '확인' } }, ['억양']), 귀.갈래지문짓기({ 억양: { 세기: '확인' }, 또렷함: { 세기: '확인' } }, ['억양', '또렷함']));
});

test('GD9 — 모델 호출마다 남은 기한을 timeoutMs로 넘기고 답이 온 뒤에도 기한을 보며(넘겼으면 확인 청취를 부르지 않는다), 소리 풀기(ffmpeg)에도 남은 기한을 넘긴다', async (t) => {
  let 시계 = 0;
  const 시간들 = [];
  const A = 이름넷[0];
  const 앞으로 = 듣기짓기(글넷, { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함' } : {}), 뒤: () => { 시계 += 600_000; } });
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 원풀기 = 짓은.deps.풀기;
  짓은.deps.풀기 = (f, 율, 시간) => { 시간들.push(시간); return 원풀기(f, 율); };
  const 감싼 = async (arg) => { 시간들.push(['듣기', arg.timeoutMs]); return 앞으로.fn(arg); };
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기: 감싼, 본보기: 본보기짓기(t), 덧deps: { 지금: () => 시계 } });
  assert.equal(시간들[0], 900_000, '최종본 풀기에 남은 기한');
  assert.ok(시간들.filter((x) => typeof x === 'number').every((x) => x >= 1000 && x <= 900_000));
  assert.deepEqual(시간들.filter(Array.isArray), [['듣기', 900_000], ['듣기', 300_000]], '확인 청취는 줄어든 남은 기한으로');
  assert.equal(줄찾기(r, A).판정, '확인');
  // 첫 답이 기한을 넘겨 오면 그 답은 쓰되 확인 청취 · 다음 묶음을 부르지 않는다
  let 시계2 = 0;
  const 늦음 = 듣기짓기(글넷, { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함' } : {}), 뒤: () => { 시계2 += 10_000_000; } });
  const r2 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기: 늦음, 본보기: 본보기짓기(t), 덧deps: { 지금: () => 시계2 } });
  assert.deepEqual(늦음.받은.map((b) => b.salt), ['']);
  assert.deepEqual([줄찾기(r2, A).판정, 줄찾기(r2, A).모델.다시못들음], ['참고', true]);
  assert.deepEqual([r2.귀.모델의귀.상태, r2.끝코드], ['기한 넘김', 2]);
  // 귀한묶음듣기 — 남은 기한이 없으면 부르지 않는다
  let 불림 = 0;
  const 없음 = await 귀.귀한묶음듣기({ 대상: [], 본보기: {}, 듣기: async () => { 불림 += 1; return { error: 'x' }; }, 남은: () => 0 });
  assert.deepEqual([없음.ok, 없음.기한넘김, 불림], [false, true, 0]);
  // 구독 통로 — 한판듣기에 상한(150초)과 남은 기한 가운데 짧은 쪽을 넘긴다
  const 관문 = require('../tools/lib/오디오청취관문.js');
  const [옛준비, 옛한판] = [관문.청취준비, 관문.한판듣기];
  const 받은시간 = [];
  관문.청취준비 = () => ({});
  관문.한판듣기 = async (o) => { 받은시간.push(o.timeoutMs); return { error: '시험' }; };
  try {
    const 듣기 = 귀.구독듣기만들기({ timeoutMs: 150_000 });
    await 듣기({ items: [], salt: '', timeoutMs: 42_000 });
    await 듣기({ items: [], salt: '', timeoutMs: 10 });
    await 듣기({ items: [], salt: '' });
    assert.deepEqual(받은시간, [42_000, 1000, 150_000]);
  } finally { 관문.청취준비 = 옛준비; 관문.한판듣기 = 옛한판; }
});

test('GD10 — 좋은 본보기를 「확인」으로 들은 회차도 믿지 않는다(좋은 본보기는 「통과」일 때만 맞다)', async (t) => {
  assert.match(귀.본보기검증([{ id: '본보기g1', expect: 'ok', 판정: '확인' }]), /좋은 본보기 본보기g1를 확인으로 들음/);
  assert.equal(귀.본보기검증([{ id: '본보기g1', expect: 'ok', 판정: '통과' }, { id: '본보기b1', expect: 'broken', 판정: '확인' }]), null);
  const 듣기 = 듣기짓기(글넷, { 답하기: (x) => (x.ref && x.expect !== 'broken' ? { 판정: '확인' } : {}) });
  const r = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t) });
  assert.deepEqual(듣기.받은.map((b) => b.salt), ['', 'retry-1']);
  assert.deepEqual([r.귀.모델의귀.상태, r.귀.상태, r.끝코드], ['못 믿음', '귀 못 믿음', 2]);
});

test('GD11 — 앞 회차 확인과 이번 갈래가 다르면(앞 먹먹함 · 이번 억양) 두 번 확인으로 보지 않고 확인 청취를 해, 거기서 풀리면 참고', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const A = 이름넷[0];
  앞회차쓰기(짓은.편, [{ 이름: A, 컷: 'C1', 초: [1, 2.6], 판정: '확인', 출처: ['모델'], 갈래: ['먹먹함'] }]);
  const 듣기 = 듣기짓기(글넷, { 답하기: (x, 부름) => (x.id === A && !부름.salt.startsWith('confirm-') ? { 자연스러움: '어색함' } : {}) });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  assert.ok(듣기.받은.some((b) => b.salt === `confirm-${A}`), '갈래가 다르면 확인 청취를 한다');
  const a = 줄찾기(r, A);
  assert.deepEqual([a.판정, a.모델.결과, a.모델.앞회차와함께 || false, a.모델.들은횟수], ['참고', '참고', false, 2]);
  // 같은 갈래(억양)로 또 걸리면 확인 청취 없이 확인
  const 짓은2 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(짓은2.편, [{ 이름: A, 컷: 'C1', 초: [1, 2.6], 판정: '확인', 출처: ['모델'], 갈래: ['억양', '먹먹함'] }]);
  const 듣기2 = 듣기짓기(글넷, { 답하기: (x) => (x.id === A ? { 자연스러움: '어색함' } : {}) });
  const r2 = await 재어(t, 짓은2, { 설정: 설정짓기(t, 귀켬), 듣기: 듣기2, 본보기: 본보기짓기(t), 출력: 지금판(짓은2.편) });
  assert.ok(!듣기2.받은.some((b) => b.salt.startsWith('confirm-')));
  assert.deepEqual([줄찾기(r2, A).판정, 줄찾기(r2, A).갈래, 줄찾기(r2, A).모델.앞회차와함께], ['확인', ['억양'], true]);
});

test('GD12 — 이름이 사라진 앞 회차 모델 확인 줄이 한 컷에 둘 이상이면 아무도 다시 듣지 못한 그 컷에서 모두 잇는다', async (t) => {
  const 컷셋 = [{ cut: 'C1', t: 0, dur: 4.5 }, { cut: 'C2', t: 4.5, dur: 3 }, { cut: 'C3', t: 7.5, dur: 4.5 }];
  const 줄들 = [
    { 컷: 'C1', 글: '오늘 저녁 뭐 먹을까', 시작: 0.8, 끝: 2.2 },
    { 컷: 'C2', 글: '좋아 바로 가자', 시작: 5.0, 끝: 6.2 },
    { 컷: 'C3', 글: '내일은 비가 온대요', 시작: 8.0, 끝: 9.4, 들림: false },
  ];
  const 옛1 = 줄이름('C3', '예전 셋째 컷 첫 대사');
  const 옛2 = 줄이름('C3', '예전 셋째 컷 둘째 대사');
  const 짓은 = 편짓기(t, { 줄들, 컷표: 원고표(줄들, 컷셋), 길이초: 12 });
  앞회차쓰기(짓은.편, [
    { 이름: 옛1, 컷: 'C3', 초: [8, 8.6], 판정: '확인', 출처: ['모델'], 갈래: ['말투'] },
    { 이름: 옛2, 컷: 'C3', 초: [8.8, 9.4], 판정: '확인', 출처: ['모델'], 갈래: ['억양'] },
  ]);
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기: 듣기짓기(줄들.map((z) => z.글)), 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  const 이은 = r.귀.줄.filter((z) => z.이어옴);
  assert.deepEqual(이은.map((z) => [z.이름, z.컷, z.판정, z.갈래]), [[옛1, 'C3', '확인(다시 듣지 못함)', ['말투']], [옛2, 'C3', '확인(다시 듣지 못함)', ['억양']]]);
  assert.equal(r.귀.수.다시듣지못함, 2);
  assert.deepEqual(귀.귀결과만들기(r.귀).먼저들어보실자리.map((z) => z.이름).sort(), [옛1, 옛2].sort());
});

/* ───────── GPT 6.2 재검수(origin-261205-video-gate-c) 지적 GC1 · GC3 · GC6~GC11 회귀 ───────── */

test('GC1(재검수) — 캐시 자리가 고정 이름(귀-캐시.json)만 무시되고 실제 캐시 파일(귀-<지문>.json)이 무시되지 않으면 그 파일을 쓰지 않고 멈춘다', { skip: git있나 ? false : 'git이 없다' }, async (t) => {
  const 저장소 = 임시(t, '마감귀-저장소-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  const 견본 = `귀-${'0'.repeat(64)}.json`;
  fs.writeFileSync(path.join(저장소, '.gitignore'), `캐시/귀-캐시.json\n캐시/${견본}\n`);
  const 캐시 = path.join(저장소, '캐시');
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  await assert.rejects(재어(t, 짓은, { 캐시 }), /마감귀 캐시\(.*귀-[0-9a-f]{64}\.json\).*무시되지 않는 자리/);
  const 남은 = fs.existsSync(캐시) ? fs.readdirSync(캐시).filter((n) => /^귀-[0-9a-f]{64}\.json$/.test(n) && n !== 견본) : [];
  assert.deepEqual(남은, [], '받아 적은 대사가 든 캐시 파일을 쓰지 않는다');
  // 실제 이름 꼴까지 무시되면 쓴다
  fs.writeFileSync(path.join(저장소, '.gitignore'), '캐시/\n');
  const r = await 재어(t, 짓은, { 캐시 });
  assert.equal(r.끝코드, 0);
  assert.ok(fs.readdirSync(캐시).some((n) => /^귀-[0-9a-f]{64}\.json$/.test(n)));
});

test('GC3(재검수) — 보고 절은 고른 시작 줄 아래 가장 먼저 나오는 끝 표식까지만 지우고, 코드 펜스 안에 따온 표식은 표식으로 보지 않는다', () => {
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 모델의귀: { 상태: '들음' }, 수: { 줄: 0, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 0 }, 줄: [], 먼저들어보실자리: [] };
  const 보고 = [
    '# 마감 관문 보고', '', '## 컷별', '', '- C1 그대로', '',
    귀.절시작, '## 귀', '옛 절', 귀.절끝, '',
    '## 검수자 메모', '', '아래는 표식 예시다.', '```', 귀.절시작, 귀.절끝, '```', '', '메모 끝 — 지워지면 안 된다.', '',
  ].join('\n');
  const 새 = 귀.보고고치기(보고, 결과);
  assert.ok(!새.includes('옛 절'), '옛 귀 절은 걷는다');
  for (const 줄 of ['## 검수자 메모', '아래는 표식 예시다.', '메모 끝 — 지워지면 안 된다.']) assert.ok(새.includes(줄), `검수자 메모가 남는다: ${줄}`);
  assert.equal(새.split('\n').filter((l) => l === '```').length, 2, '코드 펜스와 그 안의 따온 표식이 남는다');
  assert.equal(귀.보고고치기(새, 결과), 새, '다시 돌려도 한 벌');
});

test('GC6(재검수) — 컷표 소리 칸의 한 글자 대사(「네.」 「왜?」 「응」)는 원고 대사로 남기고, 감탄음(「음」 「아」)만 뺀다', () => {
  assert.deepEqual(귀.따옴말들('인물: “네.”'), ['네.']);
  assert.deepEqual(귀.따옴말들('“왜?” 그리고 “응” 하고 “음” “아” “뭐”'), ['왜?', '응', '뭐']);
  const 얻음 = 귀.줄얻기({ 표: { detail: [{ cut: 'C1', 소리: '인물: “네.”' }] } });
  assert.notEqual(얻음.길, '받아쓰기', '한 글자 대사만 있는 편도 받아쓰기 길로 빠지지 않는다');
  assert.deepEqual(얻음.줄.map((z) => [z.컷, z.글]), [['C1', '네.']]);
});

test('GC7(재검수) — 앞 회차가 소리 없음 · 못 잼으로 줄을 재지 못했으면 그 앞의 마지막으로 잰 회차의 편 빠르기 걸림을 잇는다', async (t) => {
  const 설정 = 설정짓기(t, (s) => { s.기계값.편빠르기 = { ...s.기계값.편빠르기, 세기: '걸림', 문턱: { 아래: 5.5, 위: null } }; });
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  앞회차쓰기(짓은.편, [{ 이름: 귀.편줄이름, 컷: null, 초: [null, null], 판정: '걸림', 출처: ['기계'], 갈래: ['편 빠르기'], 고칠곳: ['편 전체'], 고칠법: ['앞 회차 편 고칠 법'] }]);
  for (const [폴더, 상태] of [['마감_20261202-0900', '소리 없음'], ['마감_20261203-0900', '못 잼']]) {
    const d = path.join(짓은.편, '검수', 폴더);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, '귀결과.json'), JSON.stringify({ 판: 1, 상태, 최종: { 이름: '최종.mp4' }, 줄: [] }));
  }
  assert.equal(귀.앞귀결과찾기(짓은.편, 지금판(짓은.편).replace(/[\\/]판$/, '')).폴더, '마감_20261201-0900');
  const r = await 재어(t, 짓은, { 설정, 출력: 지금판(짓은.편) });
  assert.deepEqual([r.귀.편.판정, r.귀.편.갈래], ['걸림(다시 재지 못함)', ['편 빠르기']]);
  assert.equal(r.끝코드, 1);
});

test('GC8 · GC9(재검수) — 숫자 읽기는 앞뒤 낱말 문맥으로 고르고(다른 대사의 「삼촌」으로 「3 개」를 「삼」으로 읽지 않는다), 빠르기의 음절은 고른 읽기로 센다', () => {
  assert.equal(귀.수맞춤('3', '삼촌이왔다사과세개', { 앞: '사과', 뒤: '개' }), '세');
  assert.equal(귀.수맞춤('3', '삼촌이왔다사과세개', { 뒤: '개' }), '세');
  assert.equal(귀.수맞춤('3', '삼촌이왔다사과삼개', { 뒤: '개' }), '삼', '문맥에 실제로 한자어가 있으면 한자어');
  assert.equal(귀.수맞춤('3개', '사과세개주세요'), '세개', '낱말 안의 세는 말은 그대로 본다');
  // 다른 대사에 「오늘」의 「오」가 있어도 「5 개」는 받아 적은 「다섯 개」로 맞추고, 음절은 사과 · 다섯 · 개 = 5
  const 맞춤 = 귀.구간맞추기({ 줄들: [{ 글: '오늘 왔어' }, { 글: '사과 5 개' }], 받아쓴낱말: [['오늘', 1, 1.5], ['왔어', 1.5, 2], ['사과', 3, 3.5], ['다섯', 3.5, 4], ['개', 4, 4.3]] });
  assert.deepEqual(맞춤.map((g) => g.못맞춤), [null, null]);
  assert.equal(맞춤[1].음절, 5);
  // 원고 「5개」를 받아쓰기가 「다섯 개」로 적었으면 3음절(한자어 「오 개」 2음절이 아니다) — 정렬기로 맞춰도 같다
  const 하나 = 귀.구간맞추기({ 줄들: [{ 글: '5개' }], 받아쓴낱말: [['다섯', 1, 1.3], ['개', 1.3, 1.5]] });
  assert.deepEqual([하나[0].못맞춤, 하나[0].음절], [null, 3]);
  const 정 = 귀.구간맞추기({ 줄들: [{ 글: '5개' }], 받아쓴낱말: [['다섯', 1, 1.3], ['개', 1.3, 1.5]], 정렬낱말: [['다섯개', 1, 1.5]] });
  assert.deepEqual([정[0].못맞춤, 정[0].길, 정[0].음절], [null, '정렬기', 3]);
});

test('GC10(재검수) — 들린 말 닮음 문턱을 올리면 옛 문턱으로 받은 캐시 판정을 쓰지 않고 다시 들어 새 문턱으로 견준다', async (t) => {
  const 캐시 = 임시(t, '마감귀-캐시-');
  const 하나 = [줄넷[0]];
  const 문턱 = (n) => 설정짓기(t, (s) => { 귀켬(s); s.모델의귀.들린말닮음최소 = n; });
  const 비슷 = { 답하기: (x) => (x.ref ? {} : { 들린말: '오늘 저녁 뭐 먹지' }) };   // 원고와 닮음 0.8
  assert.ok(귀.닮음셈(하나[0].글, '오늘 저녁 뭐 먹지') < 0.95 && 귀.닮음셈(하나[0].글, '오늘 저녁 뭐 먹지') >= 0.5);
  const 첫 = 듣기짓기([하나[0].글], 비슷);
  const r1 = await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정: 문턱(0.5), 듣기: 첫, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(r1.귀.줄[0].판정, '통과');
  const 같은 = 듣기짓기([하나[0].글], 비슷);
  await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정: 문턱(0.5), 듣기: 같은, 본보기: 본보기짓기(t), 캐시 });
  assert.equal(같은.받은.length, 0, '같은 문턱이면 캐시');
  const 높은 = 듣기짓기([하나[0].글], 비슷);
  const r3 = await 재어(t, 편짓기(t, { 줄들: 하나, 컷표: 원고표(하나) }), { 설정: 문턱(0.95), 듣기: 높은, 본보기: 본보기짓기(t), 캐시 });
  assert.ok(높은.받은.length >= 1, '문턱을 올리면 다시 듣는다');
  assert.equal(r3.귀.줄[0].모델.결과, '버림', '새 문턱으로 들린 말을 견준다');
});

test('GC11(재검수) — 앞 회차에 기계만 걸었던 갈래(먹먹함)를 이번에 모델이 처음 걸면 두 번 확인으로 보지 않고 확인 청취를 한다', async (t) => {
  const A = 이름넷[0];
  const 먹먹 = (x) => (x.id === A ? { 또렷함: '먹먹함' } : {});
  // 앞 회차: 기계가 대역(먹먹함)을, 모델이 억양을 걸었다 — 귀결과 줄의 갈래에는 둘이 섞여 있다
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(짓은.편, [{ 이름: A, 컷: 'C1', 초: [1, 2.6], 판정: '확인', 출처: ['기계', '모델'], 갈래: ['먹먹함', '억양'], 값: { 대역: 1200 }, 세기: { 대역: '확인' } }]);
  const 듣기 = 듣기짓기(글넷, { 답하기: 먹먹 });
  const r = await 재어(t, 짓은, { 설정: 설정짓기(t, 귀켬), 듣기, 본보기: 본보기짓기(t), 출력: 지금판(짓은.편) });
  assert.ok(듣기.받은.some((b) => b.salt === `confirm-${A}`), '모델이 처음 건 갈래는 확인 청취를 한다');
  const a = 줄찾기(r, A);
  assert.deepEqual([a.모델.결과, a.모델.들은횟수, a.모델.앞회차와함께 || false, a.모델갈래], ['확인', 2, false, ['먹먹함']]);
  assert.deepEqual(귀.귀결과만들기(r.귀).줄.find((z) => z.이름 === A).모델갈래, ['먹먹함'], '다음 회차가 견주도록 모델 갈래를 남긴다');
  // 앞 회차에 모델이 먹먹함을 걸었으면(모델갈래) 확인 청취 없이 두 번 확인이다
  const 짓은2 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(짓은2.편, [{ 이름: A, 컷: 'C1', 초: [1, 2.6], 판정: '확인', 출처: ['기계', '모델'], 갈래: ['먹먹함'], 모델갈래: ['먹먹함'], 세기: { 대역: '확인' } }]);
  const 듣기2 = 듣기짓기(글넷, { 답하기: 먹먹 });
  const r2 = await 재어(t, 짓은2, { 설정: 설정짓기(t, 귀켬), 듣기: 듣기2, 본보기: 본보기짓기(t), 출력: 지금판(짓은2.편) });
  assert.ok(!듣기2.받은.some((b) => b.salt.startsWith('confirm-')));
  assert.deepEqual([줄찾기(r2, A).판정, 줄찾기(r2, A).모델.앞회차와함께], ['확인', true]);
});

/* ── GPT 검수(origin-261205-video-gate-d) 회귀 — GC1 · GC2 · GC5 · GC6 · GB8(판 도구) · GA1(판 도구 메모자리) ── */
const 판도구파일 = path.join(뿌리, 'tools', '영상관문판.py');
const 파이썬있나 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys'], { encoding: 'utf8' }).status === 0;
// 판 도구(파이썬)를 numpy · Pillow 없이 불러 도우미만 돌린다 — 빈 꼴 모듈을 앞에 끼운다(tests/영상관문.test.js의 판도구돌리기와 같은 셈)
function 판도구(t, 몸) {
  const 임 = 임시(t, '판도구-');
  for (const p of ['numpy/__init__.py', 'PIL/__init__.py', 'PIL/Image.py', 'PIL/ImageDraw.py', 'PIL/ImageFont.py']) {
    fs.mkdirSync(path.dirname(path.join(임, '빈모듈', p)), { recursive: true });
    fs.writeFileSync(path.join(임, '빈모듈', p), '');
  }
  const 머리 = ['import sys, json, os, pathlib, subprocess, importlib.util', 'sys.path.insert(0, sys.argv[2])',
    'spec = importlib.util.spec_from_file_location("판도구", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    '임시 = pathlib.Path(sys.argv[3])'].join('\n');
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', `${머리}\n${몸}`, 판도구파일, path.join(임, '빈모듈'), 임], { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

test('GC1(d) — 무시되는 폴더 안의 귀.json이 추적 파일을 가리키는 심볼릭 링크(깨진 링크 포함)면 공개자리막기가 링크를 끝까지 풀어 막는다', { skip: (git있나 ? false : 'git이 없다') || (process.platform === 'win32' && '심볼릭 링크 권한') }, (t) => {
  const 저장소 = 임시(t, '마감귀-링크-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  fs.writeFileSync(path.join(저장소, '.gitignore'), '**/검수/**/판/\n');
  const 판 = path.join(저장소, '편', '검수', '마감_1', '판');
  fs.mkdirSync(판, { recursive: true });
  const 추적 = path.join(저장소, 'docs', '추적.json');
  fs.mkdirSync(path.dirname(추적), { recursive: true });
  fs.writeFileSync(추적, '{"추적": true}');
  // 링크 자리 자체는 무시되는 자리다 — 링크를 풀지 않으면 통과했다
  assert.equal(spawnSync('git', ['-C', 저장소, 'check-ignore', '-q', '--', path.join(판, '귀.json')]).status, 0);
  fs.symlinkSync(추적, path.join(판, '귀.json'));
  assert.throws(() => 귀.공개자리막기(path.join(판, '귀.json'), '--출력의 귀.json'), /무시되지 않는 자리/);
  // 깨진 링크 — 아직 없는 추적 자리를 가리켜도 그 자리를 묻는다
  fs.symlinkSync(path.join(저장소, 'docs', '새파일.json'), path.join(판, '깨진.json'));
  assert.throws(() => 귀.공개자리막기(path.join(판, '깨진.json'), '캐시'), /무시되지 않는 자리/);
  // 무시되는 자리를 가리키는 링크와 링크 아닌 파일은 그대로 받는다
  const 다른판 = path.join(저장소, '편', '검수', '마감_2', '판');
  fs.mkdirSync(다른판, { recursive: true });
  fs.writeFileSync(path.join(다른판, '귀.json'), '{}');
  fs.symlinkSync(path.join(다른판, '귀.json'), path.join(판, '무시링크.json'));
  귀.공개자리막기(path.join(판, '무시링크.json'), '귀.json');
  귀.공개자리막기(path.join(다른판, '귀.json'), '귀.json');
  assert.equal(fs.readFileSync(추적, 'utf8'), '{"추적": true}', '추적 파일은 그대로');
});

test('GC1 · GB8(d) — 판 도구 안올라가는지도 대상 파일 심볼릭 링크를 풀어 막고, 저장소 바로 아래 「..본보기」 같은 폴더는 저장소 안으로 본다', { skip: (git있나 && 파이썬있나 ? false : 'git · 파이썬이 없다') || (process.platform === 'win32' && '심볼릭 링크 권한') }, (t) => {
  const 나감 = 판도구(t, `
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/판/\\n", encoding="utf-8")
판 = 저장소 / "편" / "검수" / "마감_1" / "판"
판.mkdir(parents=True)
추적 = 저장소 / "docs" / "추적.json"
추적.parent.mkdir(parents=True)
추적.write_text("{}", encoding="utf-8")
os.symlink(추적, 판 / "귀.json")
os.symlink(저장소 / "docs" / "없는.json", 판 / "깨진.json")
(판 / "보통.json").write_text("{}", encoding="utf-8")
점점 = 저장소 / "..본보기"
점점.mkdir()
print(json.dumps({
  "링크": m.안올라가는지([판 / "귀.json"]),
  "깨진": m.안올라가는지([판 / "깨진.json"]),
  "보통": m.안올라가는지([판 / "보통.json", 판 / "새.json"]),
  "점점": m.안올라가는지([점점 / "색인.json"]),
}, ensure_ascii=False))
`);
  assert.equal(나감.링크[0], false, JSON.stringify(나감.링크));
  assert.match(나감.링크[1], /무시 규칙에 걸리지 않아/);
  assert.equal(나감.깨진[0], false, JSON.stringify(나감.깨진));
  assert.deepEqual(나감.보통, [true, null]);
  assert.equal(나감.점점[0], false, '「..본보기」는 저장소 밖이 아니다 — 무시 규칙에 걸리지 않으면 막는다');
});

test('GC2(d) — 정렬기가 「5개」를 숫자 그대로 두고 받아쓰기가 「다섯 개」를 들었으면 빠르기 음절은 실제 발음(7음절)으로 센다', () => {
  const 줄들 = [{ 글: '5개 더 주세요' }];
  const 받아쓴낱말 = [['다섯', 1, 1.3], ['개', 1.3, 1.5], ['더', 1.5, 1.7], ['주세요', 1.7, 2.3]];
  const 정렬낱말 = [['5개', 1, 1.5], ['더', 1.5, 1.7], ['주세요', 1.7, 2.3]];
  const r = 귀.구간맞추기({ 줄들, 받아쓴낱말, 정렬낱말 });
  assert.deepEqual([r[0].못맞춤, r[0].길, r[0].음절], [null, '정렬기', 7]);
  // 정렬기도 「다섯개」로 적었으면 그대로 7, 받아쓰기도 숫자면 정렬기 쪽 읽기
  assert.equal(귀.구간맞추기({ 줄들, 받아쓴낱말, 정렬낱말: [['다섯개', 1, 1.5], ['더', 1.5, 1.7], ['주세요', 1.7, 2.3]] })[0].음절, 7);
  // 고르기만 따로 — 받아쓰기 읽기가 숫자면 정렬기 쪽을 그대로 둔다
  assert.equal(귀.구간맞추기({ 줄들, 받아쓴낱말: [['5개', 1, 1.5], ['더', 1.5, 1.7], ['주세요', 1.7, 2.3]], 정렬낱말 })[0].음절, 6);
});

test('GC5(d) — 맨 위 요약 표식을 찾을 때 코드 펜스 안의 인용은 건드리지 않는다(검수자 메모의 코드 블록을 지우지 않는다)', () => {
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 정렬: '정렬기', 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 0 }, 모델의귀: { 상태: '들음', agy호출: 0, 들은줄: 0, 안들은줄: 0 }, 줄: [], 먼저들어보실자리: [] };
  const 메모 = ['# 보고', '', '검수자 메모:', '```', `귀 — 따온 옛 맨 위 글 ${귀.맨위표식}`, '```', '', '~~~text', '귀 — 둘째', `이어진 줄 ${귀.맨위표식}`, '~~~', '끝 글', ''].join('\n');
  const 한번 = 귀.보고고치기(메모, 결과);
  assert.ok(한번.includes(['```', `귀 — 따온 옛 맨 위 글 ${귀.맨위표식}`, '```'].join('\n')), 한번);
  assert.ok(한번.includes(['~~~text', '귀 — 둘째', `이어진 줄 ${귀.맨위표식}`, '~~~'].join('\n')), 한번);
  assert.match(한번, /^# 보고\n귀 — /);
  assert.equal(귀.보고고치기(한번, 결과), 한번, '다시 돌려도 한 벌 — 펜스 밖 맨 위 줄만 바꾼다');
  assert.equal(한번.split(`귀 — 먼저 들어 보실 자리 없음 ${귀.맨위표식}`).length, 2);
});

test('GC6(d) — 판목록이 이번 회차 마감귀를 못 받았다고 적었거나 귀.json의 최종본 지문이 판목록과 다르면 싣기가 옛 귀.json을 싣지 않는다', (t) => {
  const 검수 = 임시(t, '마감귀-싣기-');
  const 판 = path.join(검수, '판');
  fs.mkdirSync(판, { recursive: true });
  const 귀글 = (지문) => JSON.stringify({ 상태: '잼', 줄얻은길: '원고', 최종: { 이름: '최종.mp4', 지문 }, 수: { 줄: 0, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0 }, 줄: [], 모델의귀: { 상태: '들음' } });
  const 판목록 = (덧) => fs.writeFileSync(path.join(판, '판목록.json'), JSON.stringify({ 끝코드: 0, 컷: [], ...덧 }));
  fs.writeFileSync(path.join(판, '귀.json'), 귀글('옛지문'));
  // 판목록이 없으면(단독 귀.json) 예전처럼 싣는다
  assert.equal(귀.싣기(검수).끝코드, 0);
  fs.rmSync(path.join(검수, '귀결과.json'));
  // 칸이 없는 옛 판목록도 싣는다
  판목록({});
  assert.equal(귀.싣기(검수).끝코드, 0);
  fs.rmSync(path.join(검수, '귀결과.json'));
  // 이번 마감귀가 막혔다 — 옛 귀를 싣지 않는다
  판목록({ 최종지문: '새지문', 마감귀: { 상태: '못함', 까닭: '마감귀를 띄우지 않음: 무시 규칙에 걸리지 않아' } });
  const 막힘 = 귀.싣기(검수);
  assert.equal(막힘.끝코드, 2);
  assert.match(막힘.까닭, /마감귀가 결과를 내지 못했다.*못함/);
  assert.equal(fs.existsSync(path.join(검수, '귀결과.json')), false);
  판목록({ 최종지문: '새지문', 마감귀: { 상태: '안 켬' } });
  assert.equal(귀.싣기(검수).끝코드, 2, '관문이 마감귀를 끈 회차라도 옛 최종본의 귀는 싣지 않는다');
  // 마감귀는 받았다는데 귀.json의 최종본 지문이 다르다 — 옛 최종본의 귀
  판목록({ 최종지문: '새지문', 마감귀: { 상태: '받음', 까닭: '' } });
  const 다름 = 귀.싣기(검수);
  assert.equal(다름.끝코드, 2);
  assert.match(다름.까닭, /최종본 지문이 이번 회차 판목록의 최종본 지문과 다르다/);
  assert.equal(fs.existsSync(path.join(검수, '귀결과.json')), false);
  // 같은 지문이면 싣는다
  fs.writeFileSync(path.join(판, '귀.json'), 귀글('새지문'));
  assert.equal(귀.싣기(검수).끝코드, 0);
  fs.rmSync(path.join(검수, '귀결과.json'));
  // 관문이 마감귀를 끈 회차(「안 켬」)에 판을 지은 뒤 손으로 이번 최종본을 돌린 귀는 지문이 같으면 싣는다(판목록보다 뒤에 쓴 귀.json — GD5)
  판목록({ 최종지문: '새지문', 마감귀: { 상태: '안 켬', 까닭: '' } });
  const 판때 = fs.statSync(path.join(판, '판목록.json')).mtime;
  fs.utimesSync(path.join(판, '귀.json'), 판때, new Date(판때.getTime() + 60_000));
  assert.equal(귀.싣기(검수).끝코드, 0);
  // 판목록이 깨졌으면 가리지 못해 싣지 않는다
  fs.writeFileSync(path.join(판, '판목록.json'), '{깨짐');
  assert.equal(귀.싣기(검수).끝코드, 3);
  // 명령줄도 같은 끝 코드
  판목록({ 최종지문: '새지문', 마감귀: { 상태: '못함', 까닭: '시간 넘김' } });
  const 줄 = spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), '싣기', 검수], { encoding: 'utf8' });
  assert.equal(줄.status, 2, 줄.stderr);
});

test('GA1 · GC6(d) — 판 도구는 메모 자리 판정(메모자리)을 git으로 물어 싣고, 귀받기는 받은 결과를 상태로 돌려준다', { skip: git있나 && 파이썬있나 ? false : 'git · 파이썬이 없다' }, (t) => {
  const 나감 = 판도구(t, `
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/판/\\n편/검수/*/메모/\\n", encoding="utf-8")
무시 = 저장소 / "편" / "검수" / "마감_1"
공개 = 저장소 / "review-output"
밖 = 임시 / "밖" / "마감_1"
for d in (무시 / "판", 공개 / "판", 밖 / "판"):
    d.mkdir(parents=True)
모름 = 임시 / "모름" / "마감_1"
(모름 / "판").mkdir(parents=True)
(임시 / "모름" / ".git").write_text("gitdir: 없는/자리", encoding="utf-8")   # 위에 .git이 있는데 git이 답하지 못한다
class 일:
    def __init__(s, 코드): s.코드 = 코드
    def wait(s, timeout=None): return s.코드
(무시 / "판" / "귀.json").write_text(json.dumps({"수": {"줄": 2}}), encoding="utf-8")
도구, 못함 = [], []
받음 = m.귀받기(일(0), 1e18, 무시 / "판", 도구, 못함)
없음 = m.귀받기(일(3), 1e18, 공개 / "판", 도구, 못함)
print(json.dumps({"무시": m.메모자리(무시, 무시 / "판"), "공개": m.메모자리(공개, 공개 / "판"), "밖": m.메모자리(밖, 밖 / "판"),
  "모름": m.메모자리(모름, 모름 / "판"), "받음": 받음, "없음": 없음}, ensure_ascii=False))
`);
  assert.equal(나감.무시.됨, true, JSON.stringify(나감.무시));
  assert.equal(나감.무시.까닭, '');
  assert.ok(path.isAbsolute(나감.무시.자리) && 나감.무시.자리.endsWith(path.join('편', '검수', '마감_1')));
  assert.equal(나감.공개.됨, false, '저장소 아래 이름 목록 밖 폴더(review-output)도 막는다');
  assert.match(나감.공개.까닭, /무시 규칙에 걸리지 않아/);
  assert.equal(나감.밖.됨, true, '저장소 밖');
  assert.equal(나감.모름.됨, false, 'git이 판정하지 못하면 됨이 아니다');
  assert.ok(나감.모름.까닭);
  assert.deepEqual(나감.받음, { 상태: '받음', 까닭: '' });
  assert.equal(나감.없음.상태, '못함');
  // 판만들기 · 견줌만판이 판목록에 메모자리 · 최종지문 · 마감귀를 싣는다
  const 원천 = fs.readFileSync(판도구파일, 'utf8');
  assert.match(원천, /"메모자리": 메모자리\(출력\.parent, 출력, 견줌목록, 등급=등급본보기, 관문=o\.관문\)/);
  assert.match(원천, /"메모자리": 메모자리\(출력, 판, 목록, 맹검=False\)/);
  assert.match(원천, /판목록\["최종지문"\] = 카본입력\["최종"\]/);
  assert.match(원천, /판목록\["마감귀"\] = 귀상태/);
});

/* ── GPT 검수(origin-261205-video-gate-e) 회귀 — GA3 · GC5(판 도구 · 마감귀) · GD4 · GD5 ── */
test('GD4(e) — 소수(0.5배)는 「영점오배」로 읽어 점까지 센다(점을 빼 05배 · 오배로 세지 않는다)', () => {
  assert.equal(귀.음절수('0.5배'), 4);
  assert.equal(귀.음절수('영 점 오 배'), 4);
  assert.equal(귀.수맞춤('0.5배'), '영점오배');
  // 맞은편 글이 숫자 꼴(05배)로 고른 읽기여도 빠르기 음절은 원 낱말의 소수 읽기로 센다
  const 줄들 = [{ 글: '0.5배 빨라' }];
  const 낱말 = [['0.5배', 0, 0.5], ['빨라', 0.5, 1]];
  const [z] = 귀.구간맞추기({ 줄들, 받아쓴낱말: 낱말 });
  assert.equal(z.음절, 6);
});

test('GD5(e) — 열린 펜스는 정보 글이 붙은 「~~~python」 줄로 닫히지 않는다', () => {
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 정렬: '정렬기', 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 0 }, 모델의귀: { 상태: '들음', agy호출: 0, 들은줄: 0, 안들은줄: 0 }, 줄: [], 먼저들어보실자리: [] };
  const 메모 = ['# 보고', '', '~~~', '~~~python', `귀 — 따온 줄 ${귀.맨위표식}`, '~~~', '끝 글', ''].join('\n');
  const 새 = 귀.보고고치기(메모, 결과);
  assert.ok(새.includes(['~~~python', `귀 — 따온 줄 ${귀.맨위표식}`, '~~~'].join('\n')), 새);
});

test('GA3 · GC5(e) — 판 도구 메모자리는 이야기 맹검 · 관문 메모 · 견줌 답 파일을 하나하나 묻고, 깨진 GIT_DIR을 물려받아도 저장소 안 공개 자리를 막는다 · 마감귀도 같다', { skip: git있나 && 파이썬있나 ? false : 'git · 파이썬이 없다' }, (t) => {
  const 나감 = 판도구(t, `
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/판/\\n편/검수/*/메모/관문메모.md\\n편/검수/*/메모/견줌_*\\n", encoding="utf-8")
자리 = 저장소 / "편" / "검수" / "마감_1"
(자리 / "판").mkdir(parents=True)
견줌 = [{"칸": "겉의 결", "차림": [{"차림": "1", "묶음": [{"묶음": 2}]}]}]
반쯤 = m.메모자리(자리, 자리 / "판", 견줌)
공개 = 저장소 / "review-output"
(공개 / "판").mkdir(parents=True)
os.environ["GIT_DIR"] = str(임시 / "없는깃")
깨진깃 = m.메모자리(공개, 공개 / "판")
print(json.dumps({"반쯤": 반쯤, "깨진깃": 깨진깃}, ensure_ascii=False))
`);
  assert.equal(나감.반쯤.됨, false, '이야기_맹검.md가 무시되지 않으면 됨이 아니다');
  for (const x of ['메모/이야기_맹검.md', '메모/관문메모.md', '메모/견줌_겉의결_1_2.txt']) assert.ok(나감.반쯤.확인한것.includes(x), x);
  assert.equal(나감.깨진깃.됨, false, '물려받은 깨진 GIT_DIR로 저장소 밖이라 읽지 않는다');
  const 저장소 = 임시(t, '마감귀-깃환경-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  const 옛 = process.env.GIT_DIR;
  process.env.GIT_DIR = path.join(저장소, '없는깃');
  try {
    assert.throws(() => 귀.공개자리막기(path.join(저장소, '공개', '귀.json'), '귀.json'), /무시되지 않는 자리/);
  } finally { if (옛 === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = 옛; }
});

/* ── GPT 델타 검수(origin-261205-video-gate-e-r2) 회귀 — GA4 · GA7 · GA10 · GA14 ── */
test('GA4(e-r2) — 천 단위 쉼표가 있는 소수(1,000.5배)는 쉼표를 떼고 「천점오배」 4음절로 센다', () => {
  assert.equal(귀.음절수('1,000.5배'), 4);
  assert.equal(귀.음절수('1000.5배'), 4);
});

test('GA10 · GA7 · GA14(e-r2) — 판 도구 메모자리는 판 폴더 그림까지 묻고(판목록만 무시되면 됨이 아니다), 견줌만은 이야기 맹검을 묻지 않으며, 물려받은 GIT_CEILING_DIRECTORIES로 저장소 밖이라 읽지 않는다 · 마감귀도 같다', { skip: git있나 && 파이썬있나 ? false : 'git · 파이썬이 없다' }, (t) => {
  const 나감 = 판도구(t, `
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/메모/\\n편/검수/*/판/판목록.json\\n", encoding="utf-8")
자리 = 저장소 / "편" / "검수" / "마감_1"
(자리 / "판").mkdir(parents=True)
그림샘 = m.메모자리(자리, 자리 / "판")
견줌만 = m.메모자리(자리, 자리 / "판", 맹검=False)
(저장소 / ".gitignore").write_text("편/검수/*/메모/\\n편/검수/*/판/\\n", encoding="utf-8")
os.environ["GIT_CEILING_DIRECTORIES"] = str(저장소)
공개 = 저장소 / "review-output"
(공개 / "판").mkdir(parents=True)
천장 = m.메모자리(공개, 공개 / "판")
print(json.dumps({"그림샘": 그림샘, "견줌만": 견줌만, "천장": 천장}, ensure_ascii=False))
`);
  assert.equal(나감.그림샘.됨, false, '판목록.json만 무시되고 판 폴더 그림이 올라가면 됨이 아니다');
  for (const x of ['판/판목록.json', '판/판_검사견본.png', '판/귀.json']) assert.ok(나감.그림샘.확인한것.includes(x), x);
  assert.ok(!나감.견줌만.확인한것.includes('메모/이야기_맹검.md'));
  assert.equal(나감.천장.됨, false, '물려받은 GIT_CEILING_DIRECTORIES로 저장소 밖이라 읽지 않는다');
  const 저장소 = 임시(t, '마감귀-천장-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  fs.mkdirSync(path.join(저장소, '공개'), { recursive: true });
  const 옛 = process.env.GIT_CEILING_DIRECTORIES;
  process.env.GIT_CEILING_DIRECTORIES = 저장소;
  try {
    assert.throws(() => 귀.공개자리막기(path.join(저장소, '공개', '귀.json'), '귀.json'), /무시되지 않는 자리/);
  } finally { if (옛 === undefined) delete process.env.GIT_CEILING_DIRECTORIES; else process.env.GIT_CEILING_DIRECTORIES = 옛; }
});

/* ───────── 영상 관문 마감 검수(origin-261205-전체-video-gate-hear-and-compare-close) GD1~GD6 회귀 ───────── */

test('마감 검수 GD1 — 귀 절 아래 빈칸 넷 · 탭으로 들여쓴 코드 블록에 든 시작 · 끝 표식과 맨 위 줄은 실제 표식으로 보지 않고 그 메모를 지우지 않는다', () => {
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 모델의귀: { 상태: '들음', 갈래: '들음', agy호출: 1, 들은줄: 1, 안들은줄: 0 }, 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 0 }, 줄: [], 먼저들어보실자리: [] };
  const 한번 = 귀.보고고치기('# 마감 관문 보고\n\n본문\n', 결과);
  const 메모 = ['', '## 검수 메모', '', '귀 절 표식은 이렇게 생겼다:', '', `    ${귀.절시작}`, '    검수자 메모 — 지우면 안 되는 줄', `    ${귀.절끝}`, `\t귀 — 따온 맨 위 줄 ${귀.맨위표식}`, '', '메모 끝.'].join('\n');
  const 덧붙인 = `${한번.replace(/\n+$/, '')}\n${메모}\n`;
  const 다시 = 귀.보고고치기(덧붙인, 결과);
  assert.ok(다시.includes('    검수자 메모 — 지우면 안 되는 줄'), '들여쓴 코드 블록의 메모는 남는다');
  assert.ok(다시.includes(`\t귀 — 따온 맨 위 줄 ${귀.맨위표식}`), '들여써 따온 맨 위 줄도 남는다');
  assert.ok(다시.includes('메모 끝.'));
  // 들여쓰지 않은 실제 절은 한 벌만 남는다(옛 절을 지우고 새 절을 하나 쓴다)
  const 실제시작 = 다시.split('\n').filter((l) => l === 귀.절시작).length;
  assert.equal(실제시작, 1);
  assert.equal(다시.split('\n').filter((l) => l.endsWith(귀.맨위표식) && !/^\s/.test(l)).length, 1);
  assert.equal(귀.보고고치기(다시, 결과), 다시, '여러 번 돌려도 한 벌');
});

test('마감 검수 GD2 — 앞뒤 문맥(「딱」)이 맞은편 글과 어긋나도 원래 숫자 표기를 버리지 않는다(받아쓰기가 숫자로 적은 「12초」를 한글 읽기로 바꿔 구간을 놓치지 않게)', () => {
  assert.equal(귀.수맞춤('12초', '12초', { 앞: '딱' }), '12초');
  assert.equal(귀.수맞춤('12초', '네12초면돼', { 앞: '딱' }), '12초');
  // 맞은편이 한글로 적었으면 여전히 한글 읽기를 고른다
  assert.equal(귀.수맞춤('12초', '십이초', { 앞: '딱' }), '십이초');
  assert.equal(귀.수맞춤('3', '삼촌이왔다사과세개', { 앞: '사과', 뒤: '개' }), '세');
});

test('마감 검수 GD3 — 듣기로 고른 줄 가운데 일부만 답에서 빠져도 「들음」 · 끝 코드 0으로 넘기지 않고 「못 들음」 · 끝 코드 2, 안 들은 줄로 센다', async (t) => {
  const 빠진이름 = 이름넷[1];
  const 일부빠짐 = 듣기짓기(글넷, { 답하기: (x) => (!x.ref && x.id === 빠진이름 ? null : {}) });
  const r = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기: 일부빠짐, 본보기: 본보기짓기(t) });
  assert.deepEqual([r.귀.모델의귀.상태, r.귀.상태, r.끝코드], ['못 들음', '모델의 귀 못 들음', 2]);
  assert.deepEqual([r.귀.모델의귀.들은줄수, r.귀.모델의귀.안들은줄수, r.귀.수.못들음], [3, 1, 1]);
  assert.match(r.귀.모델의귀.까닭, /들을 줄 4개 중 1개의 판정이 답에서 빠졌다/);
  assert.equal(줄찾기(r, 빠진이름).판정, '못 들음');
  assert.ok(r.귀.줄.filter((z) => z.이름 !== 빠진이름).every((z) => z.판정 === '통과'));
  const 결과 = 귀.귀결과만들기(r.귀);
  assert.deepEqual([결과.모델의귀.안들은줄, 결과.모델의귀.들은줄], [1, 3]);
  // 모두 답하면 그대로 들음 · 끝 코드 0
  const 다 = await 재어(t, 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) }), { 설정: 설정짓기(t, 귀켬), 듣기: 듣기짓기(글넷), 본보기: 본보기짓기(t) });
  assert.deepEqual([다.귀.모델의귀.상태, 다.끝코드, 다.귀.모델의귀.안들은줄수], ['들음', 0, 0]);
});

test('마감 검수 GD4 — 앞 회차에 줄 빠르기로 걸린 줄을 이번에 정렬기 없이(받아쓰기 시각 · 숫자만) 재면 통과로 풀지 않고 「걸림(다시 재지 못함)」 · 끝 코드 1로 잇는다', async (t) => {
  const 설정 = 설정짓기(t, (s) => 빠르기걸림(s, 1));
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  앞회차쓰기(짓은.편, [0, 2].map((k) => ({ 이름: 이름넷[k], 컷: 줄넷[k].컷, 초: [줄넷[k].시작, 줄넷[k].끝], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 값: { 빠르기: 6 }, 세기: { 빠르기: '걸림' }, 고칠곳: ['그 줄의 목소리'], 고칠법: ['앞 회차 고칠 법'] })));
  const r = await 재어(t, 짓은, { 설정, 출력: 지금판(짓은.편) });
  assert.equal(r.귀.정렬.길, '받아쓰기 낱말 시각');
  for (const k of [0, 2]) {
    const z = 줄찾기(r, 이름넷[k]);
    assert.ok(z.시작 !== null, '구간은 잡았다');
    assert.equal(z.보인.빠르기.세기, '보이기만');
    assert.deepEqual([z.판정, z.출처, z.갈래, z.이어온고칠.고칠법], ['걸림(다시 재지 못함)', ['기계'], ['빠르기'], ['앞 회차 고칠 법']]);
  }
  assert.deepEqual([줄찾기(r, 이름넷[1]).판정, 줄찾기(r, 이름넷[3]).판정], ['통과', '통과']);
  assert.deepEqual([r.귀.수.다시재지못함, r.끝코드], [2, 1]);
  // 정렬기로 다시 재어 문턱 안이면 풀린다
  const 풀림 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(풀림.편, [{ 이름: 이름넷[0], 컷: 'C1', 초: [1, 2.6], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 세기: { 빠르기: '걸림' } }]);
  const r2 = await 재어(t, 풀림, { 설정: 설정짓기(t, (s) => 빠르기걸림(s, 100)), 출력: 지금판(풀림.편) });
  assert.deepEqual([줄찾기(r2, 이름넷[0]).판정, r2.끝코드], ['통과', 0]);
  // 앞 회차 걸림이 문턱을 잰 컨셉 밖이라 숫자만 보인 항목뿐이면 잇지 않는다(이 편에 걸지 않는 항목)
  const 컨셉 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  앞회차쓰기(컨셉.편, [{ 이름: 이름넷[0], 컷: 'C1', 초: [1, 2.6], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 세기: { 빠르기: '걸림' } }]);
  const r3 = await 재어(t, 컨셉, { 설정: 설정짓기(t, (s) => { 빠르기걸림(s, 1); s.기계값.빠르기.컨셉 = ['다른 컨셉']; }), 출력: 지금판(컨셉.편) });
  assert.equal(줄찾기(r3, 이름넷[0]).판정, '통과');
});

test('마감 검수 GD5 — 판목록 마감귀가 「안 켬」인 회차에 이번 판목록보다 먼저 쓰인 옛 귀.json은 최종본 지문이 같아도 싣지 않는다', (t) => {
  const 검수 = 임시(t, '마감귀-싣기-');
  const 판 = path.join(검수, '판');
  fs.mkdirSync(판, { recursive: true });
  const 귀파일 = path.join(판, '귀.json');
  const 목록파일 = path.join(판, '판목록.json');
  fs.writeFileSync(귀파일, JSON.stringify({ 상태: '잼', 줄얻은길: '원고', 최종: { 이름: '최종.mp4', 지문: '같은지문' }, 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0 }, 줄: [], 모델의귀: { 상태: '들음' } }));
  fs.writeFileSync(목록파일, JSON.stringify({ 끝코드: 0, 컷: [], 최종지문: '같은지문', 마감귀: { 상태: '안 켬', 까닭: '설정에서 마감관문에서돌림이 켜지지 않음' } }));
  const 판때 = fs.statSync(목록파일).mtime;
  fs.utimesSync(귀파일, 판때, new Date(판때.getTime() - 60_000));
  const 옛 = 귀.싣기(검수);
  assert.equal(옛.끝코드, 2);
  assert.match(옛.까닭, /안 켬.*판목록보다 먼저 쓰였다/);
  assert.equal(fs.existsSync(path.join(검수, '귀결과.json')), false);
  // 명령줄도 2
  const 줄 = spawnSync(process.execPath, [path.join(뿌리, 'tools', '마감귀.js'), '싣기', 검수], { encoding: 'utf8' });
  assert.equal(줄.status, 2, 줄.stderr);
  // 판을 지은 뒤 손으로 다시 돌린 귀(판목록보다 뒤)는 싣는다
  fs.utimesSync(귀파일, 판때, new Date(판때.getTime() + 60_000));
  assert.equal(귀.싣기(검수).끝코드, 0);
});

test('마감 검수 GD6 — 무시되는 판/귀.json이 다른 파일과 하드링크로 묶여 있으면 그 파일을 잘라 쓰지 않고 이 이름만 새 파일로 갈아 끼운다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 출력 = 임시(t, '마감귀-판-');
  const 추적 = path.join(임시(t, '마감귀-추적-'), '추적파일.json');
  const 원래글 = '{"추적":"원래 내용"}\n';
  fs.writeFileSync(추적, 원래글);
  fs.linkSync(추적, path.join(출력, '귀.json'));
  assert.equal(fs.statSync(추적).nlink, 2);
  const r = await 재어(t, 짓은, { 출력 });
  assert.equal(r.끝코드, 0);
  assert.equal(fs.readFileSync(추적, 'utf8'), 원래글, '하드링크된 다른 파일은 그대로');
  assert.equal(fs.statSync(추적).nlink, 1);
  const 쓴 = JSON.parse(fs.readFileSync(path.join(출력, '귀.json'), 'utf8'));
  assert.equal(쓴.도구, 'tools/마감귀.js');
  assert.deepEqual(fs.readdirSync(출력).filter((n) => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
});

/* ── GPT 재검수(origin-261205-전체-video-gate-hear-and-compare-close-r2) 회귀 — GA2 · GA4 · GA6 · GA11 · GA13 · GA14 · GA16 ── */
test('GA2(close-r2) — 귀.json 한 파일만 .gitignore에 적힌 폴더에서는 무시되지 않는 임시 파일(.tmp)을 만들지 않고, 하드링크를 끊은 뒤 귀.json만 직접 쓴다', { skip: git있나 ? false : 'git이 없다' }, async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const 저장소 = 임시(t, '마감귀-한파일-');
  assert.equal(spawnSync('git', ['init', '-q', 저장소]).status, 0);
  fs.writeFileSync(path.join(저장소, '.gitignore'), '출력/귀.json\n');
  const 출력 = path.join(저장소, '출력');
  fs.mkdirSync(출력);
  const 추적 = path.join(저장소, '추적파일.json');
  const 원래글 = '{"추적":"원래 내용"}\n';
  fs.writeFileSync(추적, 원래글);
  fs.linkSync(추적, path.join(출력, '귀.json'));
  // 임시 파일 자리는 무시되지 않는다(이 시험의 전제)
  assert.equal(spawnSync('git', ['-C', 저장소, 'check-ignore', '-q', '--', path.join(출력, '.귀.json.1.x.tmp')]).status, 1);
  const 쓴곳 = [];
  const 옛쓰기 = fs.writeFileSync, 옛열기 = fs.openSync;
  fs.writeFileSync = function 지켜본쓰기(p, ...나머지) { if (typeof p === 'string') 쓴곳.push(p); return 옛쓰기.call(this, p, ...나머지); };
  fs.openSync = function 지켜본열기(p, ...나머지) { if (typeof p === 'string') 쓴곳.push(p); return 옛열기.call(this, p, ...나머지); };
  let r;
  try { r = await 재어(t, 짓은, { 출력 }); } finally { fs.writeFileSync = 옛쓰기; fs.openSync = 옛열기; }
  assert.equal(r.끝코드, 0);
  assert.deepEqual(쓴곳.filter((p) => p.startsWith(출력) && p.endsWith('.tmp')), [], '출력 폴더에 임시 파일을 한 번도 만들지 않는다');
  assert.deepEqual(fs.readdirSync(출력), ['귀.json']);
  assert.equal(fs.readFileSync(추적, 'utf8'), 원래글, '하드링크된 추적 파일은 그대로');
  assert.equal(fs.statSync(추적).nlink, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(출력, '귀.json'), 'utf8')).도구, 'tools/마감귀.js');
  // 폴더째 무시되는 자리는 그 전처럼 임시 파일을 거쳐 갈아 끼운다(임시 파일은 남지 않는다)
  fs.writeFileSync(path.join(저장소, '.gitignore'), '출력/\n');
  const r2 = await 재어(t, 짓은, { 출력 });
  assert.equal(r2.끝코드, 0);
  assert.deepEqual(fs.readdirSync(출력), ['귀.json']);
});

test('GA11(close-r2) — 빈칸 1~3칸 뒤 탭으로 들여쓴 줄(열 4 · 들여쓴 코드 블록)의 표식은 실제 귀 절로 보지 않고 그 메모를 지우지 않는다', () => {
  const 결과 = { 상태: '잼', 줄얻은길: '원고', 모델의귀: { 상태: '들음', 갈래: '들음', agy호출: 1, 들은줄: 1, 안들은줄: 0 }, 수: { 줄: 1, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0, 먼저들어보실자리: 0 }, 줄: [], 먼저들어보실자리: [] };
  const 한번 = 귀.보고고치기('# 마감 관문 보고\n\n본문\n', 결과);
  for (const 앞 of [' \t', '  \t', '   \t']) {
    const 메모 = ['', '## 검수 메모', '', `${앞}${귀.절시작}`, `${앞}검수자 메모 — 지우면 안 되는 줄`, `${앞}${귀.절끝}`, `${앞}귀 — 따온 맨 위 줄 ${귀.맨위표식}`, '', '메모 끝.'].join('\n');
    const 다시 = 귀.보고고치기(`${한번.replace(/\n+$/, '')}\n${메모}\n`, 결과);
    assert.ok(다시.includes(`${앞}검수자 메모 — 지우면 안 되는 줄`), JSON.stringify(앞));
    assert.ok(다시.includes(`${앞}귀 — 따온 맨 위 줄 ${귀.맨위표식}`), JSON.stringify(앞));
    assert.equal(다시.split('\n').filter((l) => l === 귀.절시작).length, 1, JSON.stringify(앞));
    assert.equal(귀.보고고치기(다시, 결과), 다시, '여러 번 돌려도 한 벌');
  }
});

test('GA13(close-r2) — 앞 회차 빠르기 걸림 줄을 거친 구간에서 닮음만 다시 재면 귀결과 「세기」에 이어온 빠르기 걸림을 남겨, 두 번째 다시 회차에서도 풀리지 않는다', async (t) => {
  const 설정 = 설정짓기(t, (s) => { 빠르기걸림(s, 100); s.기계값.닮음 = { ...s.기계값.닮음, 세기: '확인', 문턱: { 아래: 1.5, 위: null } }; });
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷), 정렬없음: true });
  앞회차쓰기(짓은.편, [{ 이름: 이름넷[0], 컷: 'C1', 초: [1, 2.6], 판정: '걸림', 출처: ['기계'], 갈래: ['빠르기'], 값: { 빠르기: 9 }, 세기: { 빠르기: '걸림' }, 고칠곳: ['그 줄의 목소리'], 고칠법: ['천천히'] }]);
  const 첫판 = path.join(짓은.편, '검수', '마감_20261205-1200', '판');
  const r1 = await 재어(t, 짓은, { 설정, 출력: 첫판 });
  const z1 = 줄찾기(r1, 이름넷[0]);
  assert.ok(z1.걸린항목.some((x) => x.항목 === '닮음' && x.세기 === '확인'), JSON.stringify(z1.걸린항목));
  assert.equal(z1.판정, '걸림(다시 재지 못함)');
  assert.deepEqual(z1.이어온세기, { 빠르기: '걸림' });
  const 결과1 = 귀.귀결과만들기(r1.귀);
  const 줄1 = 결과1.줄.find((z) => z.이름 === 이름넷[0]);
  assert.deepEqual(줄1.세기, { 빠르기: '걸림', 닮음: '확인' }, '이번에 잰 닮음과 다시 재지 못한 빠르기를 함께 남긴다');
  fs.writeFileSync(path.join(path.dirname(첫판), '귀결과.json'), JSON.stringify(결과1));
  // 두 번째 다시 회차 — 여전히 정렬기 없음. 앞 회차 세기에 빠르기가 남아 있어 풀지 않는다
  const r2 = await 재어(t, 짓은, { 설정, 출력: path.join(짓은.편, '검수', '마감_20261206-1200', '판') });
  const z2 = 줄찾기(r2, 이름넷[0]);
  assert.equal(z2.판정, '걸림(다시 재지 못함)');
  assert.deepEqual(귀.귀결과만들기(r2.귀).줄.find((z) => z.이름 === 이름넷[0]).세기, { 빠르기: '걸림', 닮음: '확인' });
  assert.ok(r2.끝코드 >= 1);
});

test('GA14(close-r2) — 마감귀는 잰 컷표의 지문을 귀.json에 적고, 싣기는 판목록의 컷표지문과 다르거나 없으면 옛 원고의 귀라 싣지 않는다', async (t) => {
  const 짓은 = 편짓기(t, { 줄들: 줄넷, 컷표: 원고표(줄넷) });
  const r = await 재어(t, 짓은);
  const 표지문 = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(짓은.편, '컷표.json'))).digest('hex');
  assert.equal(r.귀.컷표지문, 표지문);
  const 검수 = 임시(t, '마감귀-싣기-');
  const 판 = path.join(검수, '판');
  fs.mkdirSync(판, { recursive: true });
  const 귀쓰기 = (덧) => fs.writeFileSync(path.join(판, '귀.json'), JSON.stringify({ 상태: '잼', 줄얻은길: '원고', 최종: { 이름: '최종.mp4', 지문: '같은지문' }, 수: { 줄: 0, 걸림: 0, 다시재지못함: 0, 확인: 0, 다시듣지못함: 0, 참고: 0, 못맞춤: 0, 못들음: 0 }, 줄: [], 모델의귀: { 상태: '들음' }, ...덧 }));
  fs.writeFileSync(path.join(판, '판목록.json'), JSON.stringify({ 끝코드: 0, 컷: [], 최종지문: '같은지문', 컷표지문: '새표', 마감귀: { 상태: '받음', 까닭: '' } }));
  귀쓰기({ 컷표지문: '옛표' });
  const 옛 = 귀.싣기(검수);
  assert.equal(옛.끝코드, 2);
  assert.match(옛.까닭, /컷표가 이번 회차 판목록의 컷표와 다르다/);
  assert.equal(fs.existsSync(path.join(검수, '귀결과.json')), false);
  귀쓰기({});
  assert.equal(귀.싣기(검수).끝코드, 2, '귀.json에 컷표지문이 없으면 싣지 않는다');
  귀쓰기({ 컷표지문: '새표' });
  assert.equal(귀.싣기(검수).끝코드, 0);
  // 판 도구가 마감 판목록에 지금 컷표의 지문을 적는다
  assert.match(fs.readFileSync(판도구파일, 'utf8'), /판목록\["컷표지문"\] = hashlib\.sha256\(표내용\)\.hexdigest\(\)/);
});

test('GA4 · GA6 · GA16(close-r2) — 판 도구: 짓지 않는 판_검사견본.jpg는 묻지 않고, 미공개 회차는 결과.json · 보고.md까지 물으며, 무시되지 않는 자리의 판 그림은 한 바이트도 쓰지 않는다', { skip: git있나 && 파이썬있나 ? false : 'git · 파이썬이 없다' }, (t) => {
  const 나감 = 판도구(t, `
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
# GA4 — 지은 그림과 판 파일만 하나하나 무시한 폴더
(저장소 / ".gitignore").write_text(chr(10).join(["편/검수/*/메모/", "편/검수/*/판/판목록.json", "편/검수/*/판/판_검사견본.png", "편/검수/*/판/귀.json", "편/검수/*/판/그림_C01.jpg", ""]), encoding="utf-8")
자리 = 저장소 / "편" / "검수" / "마감_1"
(자리 / "판").mkdir(parents=True)
(자리 / "판" / "그림_C01.jpg").write_bytes(b"x")
낱낱 = m.메모자리(자리, 자리 / "판")
# GA6 — 정식 편 검수 폴더(공개 회차) · 미공개 회차(비공개 · .tmp · 편 검수 꼴이 아닌 자리 · docs/마케팅 밖 docs)
(저장소 / ".gitignore").write_text(chr(10).join(["**/검수/*/메모/", "**/검수/*/판/", ".tmp/", "docs/다른/", ""]), encoding="utf-8")
공개회차 = m.메모자리(자리, 자리 / "판")
비공개 = m.메모자리(자리, 자리 / "판", 비공개=True)
임시자리 = 저장소 / ".tmp" / "검수" / "마감_1"
(임시자리 / "판").mkdir(parents=True)
점tmp = m.메모자리(임시자리, 임시자리 / "판")
다른docs = 저장소 / "docs" / "다른" / "검수" / "마감_1"
(다른docs / "판").mkdir(parents=True)
docs밖 = m.메모자리(다른docs, 다른docs / "판")
마케팅 = 저장소 / "docs" / "마케팅" / "편" / "검수" / "마감_1"
(마케팅 / "판").mkdir(parents=True)
정식 = m.메모자리(마케팅, 마케팅 / "판")
편비공개 = [m.편비공개({"편": {"분야": "공모전"}}), m.편비공개({"편": {"비공개": True}}), m.편비공개({"편": {"분야": "광고"}})]
# GA16 — 쓰기 직전에 묻는다: 무시되지 않는 판 그림은 쓰지 않고 막힘에 모아 메모자리가 계획된 그림으로 함께 묻는다
class 가짜그림:
    size = (8, 8)
    def convert(s, 꼴): return s
    def save(s, 곳, *a, **k):
        if hasattr(곳, "write"): 곳.write(b"jpg")
        else: pathlib.Path(곳).write_bytes(b"jpg")
(저장소 / ".gitignore").write_text(chr(10).join(["편/검수/*/메모/", "편/검수/*/판/판목록.json", "편/검수/*/판/판_검사견본.png", "편/검수/*/판/귀.json", ""]), encoding="utf-8")
새자리 = 저장소 / "편" / "검수" / "마감_2"
(새자리 / "판").mkdir(parents=True)
문 = m.그림문열기()
지문 = {}
m.저장(가짜그림(), 새자리 / "판" / "띠_C01.jpg")
m.저장(가짜그림(), 새자리 / "판" / "끝.jpg", 지문)
막힘 = [pathlib.Path(x).name for x in 문["막힘"]]
막힌자리 = m.메모자리(새자리, 새자리 / "판")
밖 = 임시 / "밖" / "판"
밖.mkdir(parents=True)
m.저장(가짜그림(), 밖 / "띠_C01.jpg")
(저장소 / ".gitignore").write_text(chr(10).join(["편/검수/*/메모/", "편/검수/*/판/", ""]), encoding="utf-8")
m.저장(가짜그림(), 새자리 / "판" / "띠_C02.jpg")
남은 = sorted(p.name for p in (새자리 / "판").iterdir())
m._그림문 = None
print(json.dumps({"낱낱": 낱낱, "공개회차": 공개회차, "비공개": 비공개, "점tmp": 점tmp, "docs밖": docs밖, "정식": 정식, "편비공개": 편비공개,
  "막힘": 막힘, "막힌자리": 막힌자리, "지문": len(지문), "밖씀": (밖 / "띠_C01.jpg").exists(), "남은": 남은}, ensure_ascii=False))
`);
  // GA4
  assert.equal(나감.낱낱.됨, true, JSON.stringify(나감.낱낱));
  assert.ok(!나감.낱낱.확인한것.includes('판/판_검사견본.jpg'));
  assert.ok(나감.낱낱.확인한것.includes('판/그림_C01.jpg'));
  // GA6
  assert.equal(나감.공개회차.됨, true, JSON.stringify(나감.공개회차));
  assert.ok(!나감.공개회차.확인한것.includes('결과.json') && !('비공개' in 나감.공개회차), '정식 편 검수 회차는 결과.json · 보고.md를 편과 함께 올린다');
  for (const k of ['비공개', '점tmp', 'docs밖']) {
    assert.equal(나감[k].됨, k === '점tmp' || k === 'docs밖', `${k}: ${JSON.stringify(나감[k])}`);
    assert.equal(나감[k].비공개, true, k);
    for (const x of ['결과.json', '보고.md']) assert.ok(나감[k].확인한것.includes(x), `${k} ${x}`);
  }
  assert.match(나감.비공개.까닭, /결과\.json|보고\.md|그림지문\.json|귀결과\.json/);
  assert.equal(나감.정식.됨, true, JSON.stringify(나감.정식));
  assert.ok(!('비공개' in 나감.정식));
  assert.deepEqual(나감.편비공개, [true, true, false]);
  // GA16
  assert.deepEqual(나감.막힘, ['띠_C01.jpg', '끝.jpg']);
  assert.equal(나감.지문, 0, '쓰지 않은 그림의 지문을 적지 않는다');
  assert.equal(나감.막힌자리.됨, false, '막혀 디스크에 없는 계획된 그림도 묻는다');
  assert.ok(나감.막힌자리.확인한것.includes('판/띠_C01.jpg'));
  assert.equal(나감.밖씀, true, '저장소 밖은 쓴다');
  assert.deepEqual(나감.남은, ['띠_C02.jpg'], '막힌 그림은 디스크에 없고, 무시되는 자리가 된 뒤의 그림만 썼다');
  assert.match(fs.readFileSync(판도구파일, 'utf8'), /if 그림문\["막힘"\]:\r?\n\s+막힌 = 그림문\["막힘"\]\r?\n\s+못함\.append\(f"판 그림/);
});
