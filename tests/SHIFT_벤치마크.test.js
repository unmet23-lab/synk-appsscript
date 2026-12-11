'use strict';
// SHIFT 3축 고정 벤치마크 하네스(tools/lib/SHIFT벤치마크.cjs · tools/SHIFT벤치마크.js) 단위 · 경계 · 호환 회귀 시험.
// 모든 쓰기는 fs.mkdtempSync(os.tmpdir()/shift-bench-*) 임시 폴더에서만 하고, 원장 연동도 그 임시 폴더를 --상태폴더로 준다.
// 시험 전후 공용 docs/오리진/수집함/shift_state/ 파일 목록과 각 파일의 실제 SHA-256이 그대로인지 단언한다(읽기만 한다). 주소 · 조직 · 값은 지어낸 것이다.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, spawn } = require('node:child_process');

const 뿌리 = path.resolve(__dirname, '..');
const 벤 = require('../tools/lib/SHIFT벤치마크.cjs');
const 적 = require('../tools/SHIFT적재분류.js');
const 만 = require('../tools/SHIFT만기추적.js');
const 도구 = path.join(뿌리, 'tools', 'SHIFT벤치마크.js');
const 만기도구 = path.join(뿌리, 'tools', 'SHIFT만기추적.js');
const 공용상태 = path.join(뿌리, 'docs', '오리진', '수집함', 'shift_state');

/* ── 공용 원장 불변 단언 ───────────────────────────────────── */

// GB4 · GB5: git status(인덱스 잠금 · 내용 변경 미감지 위험) 대신 폴더 전체(하위 포함) 파일 목록과 각 파일 실제 내용의 SHA-256 스냅샷을 비교한다.
function 공용모습(dir = 공용상태, 앞 = '') {
  const 표 = {};
  let 목록 = [];
  // GA13: 폴더가 없을 때(ENOENT)만 빈 스냅샷이다. 권한 오류(EACCES · EPERM) 등은 삼키지 않고 던진다(불변 단언이 빈 스냅샷끼리 비교해 통과하는 일 차단).
  try { 목록 = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return 표; throw e; }
  for (const e of 목록.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const 상대 = `${앞}${e.name}`; const 전체 = path.join(dir, e.name);
    if (e.isDirectory()) Object.assign(표, 공용모습(전체, `${상대}/`));
    else if (e.isFile()) 표[상대] = crypto.createHash('sha256').update(fs.readFileSync(전체)).digest('hex');
    else 표[상대] = `(${e.isSymbolicLink() ? '링크' : '기타'})`;
  }
  return 표;
}
let 공용전 = null;
before(() => { 공용전 = 공용모습(); });
after(() => { assert.deepEqual(공용모습(), 공용전, '공용 shift_state/ 파일 목록과 각 파일 SHA-256이 시험 전후로 같아야 한다'); });
/** GB2: 시험 안 git init은 Git 훅 환경 변수를 지운 깨끗한 env로 돌려 공용 .git/config를 오염시키지 않는다. */
const git깨끗env = () => { const e = { ...process.env }; for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete e[k]; return e; };

/* ── 도우미 ────────────────────────────────────────────────── */

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-bench-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const 기본env = (상태 = null) => ({ ...process.env, NODE_ENV: 'test', ...(상태 ? { SYNK_SHIFT_STATE_DIR: 상태 } : {}) });
const 돌려 = (args, { env = {}, 상태 = null } = {}) => spawnSync(process.execPath, [도구, ...args], { encoding: 'utf8', env: { ...기본env(상태), ...env } });
const 만기돌려 = (args, 상태) => spawnSync(process.execPath, [만기도구, ...args, '--상태폴더', 상태], { encoding: 'utf8', env: 기본env(상태) });
const 비동기돌려 = (args, env = {}) => new Promise((res) => {
  const c = spawn(process.execPath, [도구, ...args], { env: { ...기본env(), ...env } });
  let err = ''; let out = '';
  c.stderr.on('data', (d) => { err += d; }); c.stdout.on('data', (d) => { out += d; });
  c.on('close', (code) => res({ code, err, out }));
});
const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
const 읽 = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const 쓰 = (p, v) => { fs.writeFileSync(p, JSON.stringify(v, null, 2)); return p; };
const 복제 = (v) => JSON.parse(JSON.stringify(v));
const 파일해시 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const 무효코드 = (fn, 코드) => assert.throws(fn, (e) => {
  assert.ok(e instanceof 벤.벤치오류, `벤치오류가 아니다: ${e && e.stack}`);
  assert.equal(e.코드, 코드, e.message);
  assert.equal(e.종료, 2);
  return true;
});
const hex = (n = 64) => crypto.randomBytes(n / 2).toString('hex');
/** Windows 현재 계정 { 계정(도메인\사용자), sid } — PATH의 다른 whoami(Git coreutils 등)가 아니라 System32 whoami.exe로 얻는다. */
function 현재계정() {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
  const r = spawnSync(exe, ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
  const m = /^"([^"]+)","(S-1-[0-9-]+)"/m.exec(r.stdout || '');
  assert.ok(m, `whoami /user 결과를 읽지 못했다: ${r.stdout} ${r.stderr}`);
  return { 계정: m[1], sid: m[2] };
}

/** 초기화를 임시 폴더에서 돌리고 산출물을 읽어 돌려준다. */
function 준비(t, 축, 옵션 = {}) {
  const 폴더 = 옵션.폴더 || 임시(t);
  const 출력 = path.join(폴더, 옵션.이름 || `평가-${축}`);
  const r = 벤.초기화({ 축, 출력, 시드: 옵션.시드 ?? 'seed-1', 참가자수: 옵션.참가자수 ?? null, 과업수: 옵션.과업수 ?? null, 키출력: 옵션.키출력 ?? null, 기회: 옵션.기회 ?? null, 카테고리배분: 옵션.카테고리배분 ?? null });
  return {
    폴더, 출력, 키경로: r.키출력, r,
    시트: 읽(path.join(출력, 'eval-sheet.json')), 사전등록: 읽(path.join(출력, '사전등록.json')), manifest: 읽(path.join(출력, 'manifest.json')), 키: 읽(r.키출력),
  };
}
const 기본실험표 = {
  shortform: {
    'sf-cafe-15s': { 결과: '승', 실험: 1.5, 대안: 20, 영: true },
    'sf-lunch-15s': { 결과: '승', 실험: 3, 대안: 20, 영: false },
    'sf-event-15s': { 결과: '무', 실험: 4, 대안: 20, 영: true },
  },
  chief: {
    'ch-morning-triage': { 결과: '승', 실험: 5, 대안: 30, 영: true },
    'ch-inquiry-draft': { 결과: '무', 실험: 6.5, 대안: 25, 영: false },
    'ch-research-brief': { 결과: '승', 실험: 10, 대안: 40, 영: true },
  },
};
/** 블라인드 시트를 키로 보며 채운다(평가자 선택 흉내). 표: 과업ID → { 결과, 실험, 대안, 영, c2pa }. */
function 실험채우기(시트, 키, 표) {
  const s = 복제(시트);
  for (const h of s.항목) {
    const v = 표[h.과업ID];
    const 실험라벨 = 키.대응[h.항목ID].안A === '실험' ? '안A' : '안B';
    const 대안라벨 = 실험라벨 === '안A' ? '안B' : '안A';
    h.선택 = v.결과 === '승' ? 실험라벨 : v.결과 === '패' ? 대안라벨 : v.결과;
    h.사람수정분_실험 = v.실험; h.사람수정분_대안 = v.대안; h.수정0회 = v.영 ?? false;
    if ('c2paAiLabelCompliant' in h) h.c2paAiLabelCompliant = v.c2pa ?? true;
    if ('완성품총비용_실험' in h) { h.완성품총비용_실험 = v.비용실험 ?? 1.2; h.완성품총비용_대안 = v.비용대안 ?? 1.8; h.총소요분_실험 = v.소요실험 ?? 12; h.총소요분_대안 = v.소요대안 ?? 30; }
  }
  return s;
}
const 표고침 = (축, 고침) => { const 표 = 복제(기본실험표[축]); for (const [k, v] of Object.entries(고침)) 표[k] = { ...표[k], ...v }; return 표; };

/* ── 모티프 0단계 풀린 입력 생성기 ────────────────────────── */

const 판정양쪽 = (판정자 = null) => ({
  '1길_내장창': { 판정자: 판정자 || [{ id: 'J01', 종류: '사람', 오염건수: 0 }, { id: 'J02', 종류: '분류기', 오염건수: 0 }] },
  '2길_외부패킷': { 판정자: 판정자 || [{ id: 'J03', 종류: '사람', 오염건수: 0 }, { id: 'J04', 종류: '사람', 오염건수: 0 }] },
});
const 결과로 = (a, b, o) => (o === 'W' ? a : o === 'L' ? b : o === 'X' ? '미완료' : '무');
/**
 * 모티프 0단계 풀린 입력.
 *   규격 · 블라인드봉인과 같은 실제 배정 꼴만 만든다 — 모든 슬롯(N명 × K슬롯)에 필수 4쌍 비교와 반바넘이 하나씩 있다
 *   (예: 10명 × 8슬롯 = 주 비교 ④-b vs ② 80건 · 반바넘 80건). 결과 함수(b2 · a2 · ba · c32 · 반)의 목록은 슬롯 순번으로 순환하고,
 *   빈 목록이면 그 쌍의 비교 항목을 두지 않는다(판정기는 배정 분모를 슬롯 수로 세므로 미완료로 남는다).
 */
function 모티프입력({ N = 10, K = 10, 행순환 = true, b2 = null, a2 = null, ba = null, c32 = null, 반 = null, 과업수 = null } = {}) {
  const 조건 = 벤.조건목록;
  const 참가자 = [];
  const 외부수 = Math.ceil(N / 2);
  for (let i = 0; i < N; i++) {
    const id = `P${String(i + 1).padStart(2, '0')}`;
    const 카테고리 = 벤.카테고리목록[i % 3];
    const Ki = 과업수 ? 과업수(i) : K;
    const 산 = 벤.슬롯산술(Ki);
    const 일 = 카테고리 === 'work_chief';
    const 슬롯 = [
      ...Array.from({ length: 산.실제 }, (_, j) => ({ 과업ID: `${id}-R${j + 1}`, 과업유형: '실제', 실제과업여부: true })),
      ...['m0-work-chief', 'm0-routine-coach', 'm0-warm-companion'].slice(0, 산.대표).map((x) => ({ 과업ID: x, 과업유형: '대표', 실제과업여부: false })),
      ...(일 ? ['m0-cross-daily-1', 'm0-cross-daily-2'] : ['m0-cross-formal-1', 'm0-cross-formal-2']).map((x) => ({
        과업ID: x, 과업유형: 일 ? '비업무일상글' : '실생활격식문서', 실제과업여부: false, 문체명시지정: false, 교차평가: 판정양쪽(),
      })),
    ];
    const r = 행순환 ? i % 5 : 0;
    const 과업 = 슬롯.map((s, j) => ({ ...s, 수정조건: 조건[(j + r) % 5], 실제초안수정량: 2 + (j % 3), 쌍대: [] }));
    const 반값 = (ro) => (ro === 'W' ? '당사자A' : ro === 'L' ? '합성대조' : '무');
    // 실제 배정 꼴: 슬롯마다 필수 4쌍 비교 하나씩 + 반바넘 하나(봉인 시트 · blind-key 대응과 같은 구조)
    const 목록들 = [[b2 ? b2(i) : ['W'], 'c4b_motif', 'c2_self3'], [a2 ? a2(i) : ['W'], 'c4a_core', 'c2_self3'], [ba ? ba(i) : ['W'], 'c4b_motif', 'c4a_core'], [c32 ? c32(i) : ['W'], 'c3_day1', 'c2_self3']];
    const 반목록 = [반 ? 반(i) : 'W'].flat();
    과업.forEach((v, j) => {
      for (const [목록, a, b] of 목록들) if (목록.length) v.쌍대.push({ 짝: [a, b], 승: 결과로(a, b, 목록[j % 목록.length]) });
      v.반바넘 = 반값(반목록[j % 반목록.length]);
    });
    참가자.push({ 참가자ID: id, 카테고리, 외부: i < 외부수, 표본유형: i < 외부수 ? 벤.표본유형목록[i % 3] : '내부', 과업 });
  }
  return { 통제: { 모델ID: 'model-x-2026-12', 동일허용이력여부: true, 동일지침여부: true, 분리세션여부: true, 조건순서무작위화여부: true }, 참가자 };
}
const 미달 = (입력, 글) => { const r = 벤.모티프0단계판정(입력); assert.equal(r.통과, false, '관문 미달이어야 한다'); assert.ok(r.까닭.some((x) => 글.test(x)), `까닭에 ${글}이 없다: ${r.까닭.join(' / ')}`); return r; };

/* ══ 1. 목록 · 고정 과제 ═══════════════════════════════════ */

test('목록: 3축 고정 과제 13건(대표 9 · 교차 4) · 기준 대안 판본 6칸 고정 · 동결어 없음 · CLI 목록 --json 종료 0', () => {
  const r = 벤.목록();
  assert.equal(r.과제수, 13); assert.equal(r.대표, 9); assert.equal(r.교차, 4);
  assert.deepEqual(r.축.shortform, ['sf-cafe-15s', 'sf-lunch-15s', 'sf-event-15s']);
  assert.deepEqual(r.축.chief, ['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief']);
  assert.deepEqual(r.축.motif0, ['m0-work-chief', 'm0-routine-coach', 'm0-warm-companion', 'm0-cross-formal-1', 'm0-cross-formal-2', 'm0-cross-daily-1', 'm0-cross-daily-2']);
  for (const t of r.과제) {
    assert.deepEqual(Object.keys(t.기준대안판본).sort(), ['도구명', '모델', '비용단위', '요금제', '재생성포함여부', '측정일'].sort());
    assert.equal(t.기준대안판본.측정일, '2026-12-08');
    assert.ok(t.기준대안.length <= 60);
    assert.equal(require('../tools/lib/부서정의.cjs').동결판정([t.과제ID, t.제목, t.설명]).동결, false);
  }
  assert.equal(r.과제.find((t) => t.과제ID === 'sf-cafe-15s').기준대안, 'Creatify Pro · 2026-12-08 $55/월');
  assert.equal(r.과제.find((t) => t.과제ID === 'sf-lunch-15s').기준대안, 'HeyGen Creator · 2026-12-08 $29/월');
  assert.equal(r.과제.find((t) => t.과제ID === 'ch-morning-triage').기준대안, 'Lindy Starter · 2026-12-08 $49.99/월');
  assert.deepEqual(r.과제.filter((t) => t.과업유형 === '실생활격식문서').map((t) => t.대상카테고리), [['routine_coach', 'warm_companion'], ['routine_coach', 'warm_companion']]);
  assert.deepEqual(r.과제.filter((t) => t.과업유형 === '비업무일상글').map((t) => t.대상카테고리), [['work_chief'], ['work_chief']]);
  const p = 돌려(['목록', '--json']);
  assert.equal(p.status, 0, p.stderr);
  assert.equal(JSON.parse(p.stdout).과제수, 13);
});

/* ══ 2. 초기화 · 배정 · 봉인 ═══════════════════════════════ */

test('초기화 3축: 평가자 폴더 3파일(사전등록 · manifest · eval-sheet) + 바깥 blind-key, 해시 바인딩 · 시트에 정답 대응 없음', (t) => {
  for (const 축 of 벤.축목록) {
    const x = 준비(t, 축);
    assert.deepEqual(fs.readdirSync(x.출력).sort(), ['eval-sheet.json', 'manifest.json', '사전등록.json'].sort());
    assert.equal(path.dirname(x.키경로), path.dirname(x.출력), '키는 평가자 폴더의 형제 파일');
    assert.equal(x.키경로, `${x.출력}.blind-key.json`);
    const { sha256: s, ...본문 } = x.사전등록;
    assert.equal(s, 벤.정규해시(본문));
    assert.deepEqual(x.사전등록.과업.map((v) => v.과업ID), 벤.목록().축[축]);
    assert.equal(x.키.preregHash, 벤.정규해시(x.사전등록));
    assert.equal(x.시트.keyHash, 벤.정규해시(x.키));
    assert.equal(x.manifest.keyHash, x.시트.keyHash);
    assert.equal(x.manifest.assignmentId, x.키.assignmentId);
    assert.match(x.키.nonce, /^[0-9a-f]{64}$/);
    assert.doesNotThrow(() => 벤.봉인검증({ 시트: x.시트, 사전등록: x.사전등록, 키: x.키, manifest: x.manifest }));
    const 시트글 = JSON.stringify(x.시트);
    for (const 비밀 of ['"실험"', '"대안"', ...벤.조건목록, '당사자A', '합성대조', 'nonce']) assert.ok(!시트글.includes(비밀), `${축} 시트에 ${비밀}이 보인다`);
  }
});

test('초기화 motif0: --참가자수 8 · 13, --과업수 7 · 11은 종료 2이고 아무것도 만들지 않는다', (t) => {
  const 폴더 = 임시(t);
  for (const [깃, 값] of [['--참가자수', '8'], ['--참가자수', '13'], ['--과업수', '7'], ['--과업수', '11']]) {
    const 출력 = path.join(폴더, `거절${깃}${값}`);
    const p = 돌려(['초기화', '--축', 'motif0', '--출력', 출력, 깃, 값]);
    assert.equal(p.status, 2, `${깃} ${값}: ${p.stderr}`);
    assert.equal(fs.existsSync(출력), false);
    assert.equal(fs.existsSync(`${출력}.blind-key.json`), false);
  }
  assert.equal(돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'c'), '--참가자수', '9']).status, 2, 'chief에 --참가자수는 무효');
  assert.equal(돌려(['초기화', '--축', 'hardware', '--출력', path.join(폴더, 'h')]).status, 2);
});

test('motif0 K ∈ {8, 9, 10}: 실제 ceil(K/2) + 카테고리 일치 교차 2 + 대표 K-ceil(K/2)-2(본인 대표 우선) · 라틴 방진 인당 편차 ≤ 1 · 행 순환', (t) => {
  const 폴더 = 임시(t);
  const 기대 = { 8: [4, 2, 2], 9: [5, 2, 2], 10: [5, 2, 3] };
  for (const N of [9, 12]) {
    for (const K of [8, 9, 10]) {
      const x = 준비(t, 'motif0', { 폴더, 이름: `m-${N}-${K}`, 참가자수: N, 과업수: K });
      assert.deepEqual(벤.슬롯산술(K), { 실제: 기대[K][0], 교차: 기대[K][1], 대표: 기대[K][2] });
      const 참 = x.키.배정.참가자;
      assert.equal(참.length, N);
      const 카수 = {}; const 전체 = Object.fromEntries(벤.조건목록.map((c) => [c, 0])); const 행들 = new Set();
      for (const p of 참) {
        카수[p.카테고리] = (카수[p.카테고리] || 0) + 1;
        assert.equal(p.슬롯.length, K);
        const 실제 = p.슬롯.filter((s) => s.과업유형 === '실제');
        const 대표 = p.슬롯.filter((s) => s.과업유형 === '대표');
        const 교차 = p.슬롯.filter((s) => ['실생활격식문서', '비업무일상글'].includes(s.과업유형));
        assert.equal(실제.length, Math.ceil(K / 2)); assert.ok(실제.every((s) => s.실제과업여부 === null), '실제 과업용 슬롯은 미확인(null)');
        assert.equal(교차.length, 2);
        assert.ok(교차.every((s) => 벤.교차유형[s.과업유형].includes(p.카테고리)), '교차 과업은 카테고리 일치');
        assert.equal(대표.length, K - Math.ceil(K / 2) - 2);
        const 본인 = 벤.과제묶음.find((v) => v.카테고리 === p.카테고리).과제ID;
        assert.ok(대표.some((s) => s.과업ID === 본인), '본인 카테고리 대표 과제 우선 포함');
        const 셈 = Object.fromEntries(벤.조건목록.map((c) => [c, 0]));
        for (const s of p.슬롯) { assert.ok(!('수정조건' in s)); const c = x.키.조건순열[s.수정기호]; 셈[c] += 1; 전체[c] += 1; }
        const v = Object.values(셈);
        assert.ok(Math.max(...v) - Math.min(...v) <= 1, `${N}명×${K}: 인당 편차 ${JSON.stringify(셈)}`);
        if (K === 10) assert.ok(v.every((n) => n === 2), '10과업은 조건별 정확히 2회');
        행들.add(p.행);
      }
      for (const c of ['work_chief', 'routine_coach', 'warm_companion']) assert.ok((카수[c] || 0) >= 3, `${N}명×${K}: ${c} ${카수[c] || 0}명 < 3`);
      assert.deepEqual(Object.keys(카수).filter((c) => !벤.카테고리목록.includes(c)), [], '허용 카테고리 밖 키가 없다');
      assert.equal(행들.size, 5, '참가자 사이 행 순환');
      const 전 = Object.values(전체);
      assert.ok(Math.max(...전) - Math.min(...전) <= 2);
      assert.equal(x.사전등록.슬롯.length, N * K);
    }
  }
});

test('배정 시드 재현성 vs 블라인드 비공개성: 같은 --시드는 같은 assignmentId · 배정, 좌우 · 라벨 · nonce는 매번 다르다', (t) => {
  const 폴더 = 임시(t);
  for (const 축 of ['shortform', 'motif0']) {
    const a = 준비(t, 축, { 폴더, 이름: `${축}-a`, 시드: 'same-seed' });
    const b = 준비(t, 축, { 폴더, 이름: `${축}-b`, 시드: 'same-seed' });
    const c = 준비(t, 축, { 폴더, 이름: `${축}-c`, 시드: 'other-seed' });
    assert.equal(a.r.assignmentId, b.r.assignmentId);
    assert.deepEqual(a.키.배정, b.키.배정);
    const 계획 = (v) => { const { 등록ID, sha256, ...x } = v; return x; };
    assert.deepEqual(계획(a.사전등록), 계획(b.사전등록), '등록ID(실행마다 다름)를 뺀 사전등록 계획은 같다');
    assert.notEqual(a.사전등록.등록ID, b.사전등록.등록ID);
    assert.notEqual(a.r.assignmentId, c.r.assignmentId);
    assert.notEqual(a.키.nonce, b.키.nonce);
    assert.notEqual(a.r.keyHash, b.r.keyHash);
    if (축 === 'motif0') assert.notDeepEqual(a.키.대응, b.키.대응, '라벨 · 좌우는 시드로 재구성되지 않는다');
  }
  // shortform 좌우: 같은 시드로 여러 번 봉인하면 안A=실험 대응이 바뀌는 때가 있어야 한다(crypto 난수)
  const 배 = 벤.배정만들기({ 축: 'shortform', 시드: 'same-seed' });
  const 모양 = new Set(Array.from({ length: 24 }, () => JSON.stringify(벤.블라인드봉인(배).키.대응)));
  assert.ok(모양.size > 1);
});

test('블라인드 키 물리 분리 · 해시 불일치 거절: 키 누락 · 다른 실행 키 · 키 변조 · assignmentId · preregHash · 사전등록 sha256 · manifest', (t) => {
  const 폴더 = 임시(t);
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(폴더, 'in'), 키출력: path.join(폴더, 'in', 'k.blind-key.json') }), 'INVALID_BENCHMARK');
  const a = 준비(t, 'chief', { 폴더, 이름: 'a' });
  const b = 준비(t, 'chief', { 폴더, 이름: 'b', 시드: 'seed-2' });
  const 채움 = 실험채우기(a.시트, a.키, 기본실험표.chief);
  assert.equal(벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: a.키, manifest: a.manifest }).통과, true);
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: null }), 'KEY_MISSING');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: b.키 }), 'PREREG_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: b.사전등록, 키: b.키 }), 'KEY_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: { ...a.키, nonce: hex() } }), 'KEY_MISMATCH');
  const 대응뒤집음 = 복제(a.키); for (const v of Object.values(대응뒤집음.대응)) [v.안A, v.안B] = [v.안B, v.안A];
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: 대응뒤집음 }), 'KEY_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: { ...채움, assignmentId: hex() }, 사전등록: a.사전등록, 키: a.키 }), 'KEY_MISMATCH');
  // 사전등록 통째 바꿔치기(다른 실행 · 자체 sha256은 정상)
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: b.사전등록, 키: a.키 }), 'PREREG_MISMATCH');
  // 사전등록 본문만 고침(sha256 그대로) · 고친 뒤 sha256 다시 계산(키의 preregHash와 어긋남)
  const 고친 = 복제(a.사전등록); 고친.과업[0].기준대안판본.요금제 = 'Free';
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: 고친, 키: a.키 }), 'PREREG_MISMATCH');
  const { sha256: _, ...본 } = 고친;
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: { ...본, sha256: 벤.정규해시(본) }, 키: a.키 }), 'PREREG_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: a.키, manifest: { ...a.manifest, keyHash: hex() } }), 'KEY_MISMATCH');
  // GB6: 해시 3종은 그대로 두고 manifest.축 · 판 · 종류만 바꾼 변조도 거절
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: a.키, manifest: { ...a.manifest, 축: 'shortform' } }), 'KEY_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: a.키, manifest: { ...a.manifest, 판: 'shift-bench/v0' } }), 'KEY_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: a.사전등록, 키: a.키, manifest: { ...a.manifest, 종류: 'eval-sheet' } }), 'INVALID_BENCHMARK');
  // CLI: 폴더 입력 · 형제 키 기본, --키로 다른 실행 키, 형제 키 없음
  쓰(path.join(a.출력, 'eval-sheet.json'), 채움);
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', a.출력]).status, 0);
  // GB6 CLI: 인접 manifest.json의 축만 바꾸면 종료 2(KEY_MISMATCH), 되돌리면 다시 통과
  const 원manifest = fs.readFileSync(path.join(a.출력, 'manifest.json'));
  쓰(path.join(a.출력, 'manifest.json'), { ...a.manifest, 축: 'shortform' });
  const 축변조 = 돌려(['채점', '--종류', '실험', '--입력', a.출력]);
  assert.equal(축변조.status, 2, 축변조.stderr); assert.match(축변조.stderr, /KEY_MISMATCH/);
  fs.writeFileSync(path.join(a.출력, 'manifest.json'), 원manifest);
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', a.출력]).status, 0);
  const p = 돌려(['채점', '--종류', '실험', '--입력', a.출력, '--키', b.키경로]);
  assert.equal(p.status, 2); assert.match(p.stderr, /PREREG_MISMATCH|KEY_MISMATCH/);
  fs.renameSync(a.키경로, path.join(폴더, '치운키.json'));
  const q = 돌려(['채점', '--종류', '실험', '--입력', a.출력]);
  assert.equal(q.status, 2); assert.match(q.stderr, /KEY_MISSING/);
});

test('채점 --입력 파일: 내장 사전등록 또는 인접 사전등록.json을 대조하고, 내장과 인접이 다르거나 다른 실행 사전등록을 내장하면 종료 2', (t) => {
  const 폴더 = 임시(t);
  const a = 준비(t, 'shortform', { 폴더, 이름: 'a' });
  const b = 준비(t, 'shortform', { 폴더, 이름: 'b', 시드: 'seed-2' });
  const 채움 = 실험채우기(a.시트, a.키, 기본실험표.shortform);
  const 따로 = fs.mkdtempSync(path.join(폴더, 'loose-'));
  const 내장 = 쓰(path.join(따로, '결과.json'), { ...채움, 사전등록: a.사전등록 });
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 내장, '--키', a.키경로]).status, 0);
  const 다른내장 = 쓰(path.join(따로, '다른.json'), { ...채움, 사전등록: b.사전등록 });
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 다른내장, '--키', a.키경로]).status, 2);
  쓰(path.join(따로, '사전등록.json'), b.사전등록);
  const p = 돌려(['채점', '--종류', '실험', '--입력', 내장, '--키', a.키경로]);
  assert.equal(p.status, 2); assert.match(p.stderr, /PREREG_MISMATCH/);
  const 인접만 = 쓰(path.join(a.출력, '시트사본.json'), 채움);
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 인접만, '--키', a.키경로]).status, 0);
});

/* ══ 3. 안전 쓰기 · 락 · 롤백 · git 추적 경로 ═════════════ */

test('기본 배타 생성: 재초기화 거절(해시 불변) · 동시 초기화는 하나만 성공 · 중간 실패 시 만든 파일 · 폴더 롤백', async (t) => {
  const 폴더 = 임시(t);
  const x = 준비(t, 'chief', { 폴더, 이름: 'once' });
  const 파일들 = ['사전등록.json', 'manifest.json', 'eval-sheet.json'].map((f) => path.join(x.출력, f)).concat(x.키경로);
  const 전 = 파일들.map(파일해시);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', x.출력]);
  assert.equal(p.status, 2); assert.match(p.stderr, /ALREADY_EXISTS/);
  assert.deepEqual(파일들.map(파일해시), 전);
  // 동시 초기화
  const 출력 = path.join(폴더, 'race');
  const [r1, r2] = await Promise.all([비동기돌려(['초기화', '--축', 'motif0', '--출력', 출력]), 비동기돌려(['초기화', '--축', 'motif0', '--출력', 출력])]);
  assert.deepEqual([r1.code, r2.code].sort(), [0, 2], `${r1.err}\n${r2.err}`);
  const 키 = 읽(`${출력}.blind-key.json`);
  assert.doesNotThrow(() => 벤.봉인검증({ 시트: 읽(path.join(출력, 'eval-sheet.json')), 사전등록: 읽(path.join(출력, '사전등록.json')), 키, manifest: 읽(path.join(출력, 'manifest.json')) }));
  assert.ok(!fs.readdirSync(폴더).some((f) => f.endsWith('.write.lock')));
  // 중간 실패(3번째 · 4번째 쓰기) 롤백
  for (const n of [2, 3]) {
    const 롤 = path.join(폴더, `rollback-${n}`, '깊은', '평가');
    assert.throws(() => 벤.초기화({ 축: 'shortform', 출력: 롤, 훅: (단계, i) => { if (단계 === '쓰기전' && i === n) throw new Error('주입'); } }), (e) => e.코드 === 'WRITE_FAILED');
    assert.equal(fs.existsSync(path.join(폴더, `rollback-${n}`)), false, '이번에 만든 폴더까지 치운다');
  }
  const q = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'cli-roll')], { env: { SHIFT_BENCH_TEST_HOOK: '쓰기실패:4' } });
  assert.equal(q.status, 2);
  assert.equal(fs.existsSync(path.join(폴더, 'cli-roll')), false);
  assert.equal(fs.existsSync(path.join(폴더, 'cli-roll.blind-key.json')), false);
});

test('--덮어쓰기 중간 실패(3번째 · 4번째 교체 주입)는 기존 4파일 SHA-256을 모두 보존하고 임시 · 백업 · 락을 남기지 않는다', (t) => {
  const 폴더 = 임시(t);
  const x = 준비(t, 'motif0', { 폴더, 이름: 'ow' });
  const 파일들 = ['사전등록.json', 'manifest.json', 'eval-sheet.json'].map((f) => path.join(x.출력, f)).concat(x.키경로);
  const 전 = 파일들.map(파일해시);
  const 남은것 = () => [...fs.readdirSync(폴더), ...fs.readdirSync(x.출력)].filter((f) => /\.(tmp|bak|write\.lock)$/.test(f));
  for (const n of [2, 3]) {
    assert.throws(() => 벤.초기화({ 축: 'motif0', 출력: x.출력, 시드: 'new', 덮어쓰기: true, 훅: (단계, i) => { if (단계 === '교체전' && i === n) throw new Error('주입'); } }), (e) => e.코드 === 'WRITE_FAILED');
    assert.deepEqual(파일들.map(파일해시), 전, `${n + 1}번째 교체 실패 뒤 원상 복구`);
    assert.deepEqual(남은것(), []);
  }
  const p = 돌려(['초기화', '--축', 'motif0', '--출력', x.출력, '--덮어쓰기'], { env: { SHIFT_BENCH_TEST_HOOK: '교체실패:3' } });
  assert.equal(p.status, 2, p.stderr);
  assert.deepEqual(파일들.map(파일해시), 전);
  assert.deepEqual(남은것(), []);
  // 성공 덮어쓰기는 4파일을 한 실행 묶음으로 바꾼다
  const ok = 돌려(['초기화', '--축', 'motif0', '--출력', x.출력, '--덮어쓰기', '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(파일들.map(파일해시).every((h, i) => h !== 전[i]));
  assert.doesNotThrow(() => 벤.봉인검증({ 시트: 읽(파일들[2]), 사전등록: 읽(파일들[0]), 키: 읽(파일들[3]), manifest: 읽(파일들[1]) }));
  assert.deepEqual(남은것(), []);
});

test('동시 --덮어쓰기: 다른 --출력이 같은 --키출력을 쥐면 종료 2, 부분 락(첫 락)은 즉시 해제 · 락 경로 중복 제거', async (t) => {
  const 폴더 = 임시(t);
  const 키 = path.join(폴더, 'k-key.blind-key.json');
  const A = path.join(폴더, 'a-out'); const B = path.join(폴더, 'b-out');
  // ① 이미 잡힌 키 락: 첫 락(a-out.write.lock)을 잡은 뒤 둘째에서 실패 → 첫 락 해제
  fs.writeFileSync(`${키}.write.lock`, 'held');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', A, '--키출력', 키, '--덮어쓰기']);
  assert.equal(p.status, 2); assert.match(p.stderr, /LOCKED/);
  assert.equal(fs.existsSync(`${A}.write.lock`), false, '부분 획득한 첫 락은 즉시 unlink');
  assert.equal(fs.existsSync(A), false);
  fs.unlinkSync(`${키}.write.lock`);
  // ② 진짜 동시 실행(결정론): A는 두 락을 쥔 뒤 신호 파일이 생길 때까지 기다린다 → 락 확인 → B 종료 2 → 신호 → A 정상 종료
  const 신호 = path.join(폴더, 'go.signal');
  const 앞 = 비동기돌려(['초기화', '--축', 'chief', '--출력', A, '--키출력', 키, '--덮어쓰기'], { SHIFT_BENCH_TEST_HOOK: `신호파일대기:${신호}` });
  let a;
  try {
    for (let i = 0; i < 400 && !fs.existsSync(`${키}.write.lock`); i++) await 쉼(25);
    assert.ok(fs.existsSync(`${키}.write.lock`), 'A가 키 락을 쥐었다');
    const q = 돌려(['초기화', '--축', 'chief', '--출력', B, '--키출력', 키, '--덮어쓰기']);
    fs.writeFileSync(신호, 'go');
    assert.equal(q.status, 2, q.stderr); assert.match(q.stderr, /LOCKED/);
    assert.equal(fs.existsSync(`${B}.write.lock`), false, 'B의 첫 락(b-out)은 해제됐다');
  } finally { try { fs.writeFileSync(신호, 'go'); } catch { /* 이미 씀 */ } a = await 앞; }
  assert.equal(a.code, 0, a.err);
  assert.ok(!fs.readdirSync(폴더).some((f) => f.endsWith('.write.lock')));
  // 락 경로 정규화 · 중복 제거(Windows는 대소문자 무시)
  const 같은 = path.join(폴더, 'same');
  const 잡음 = 벤.락잡기([같은, `${같은}${path.sep}.${path.sep}`, 같은]);
  assert.equal(잡음.length, 1); 벤.락풀기(잡음);
  if (process.platform === 'win32') { const w = 벤.락잡기([같은, 같은.toUpperCase()]); assert.equal(w.length, 1); 벤.락풀기(w); }
});

test('git 추적 경로 출력 · 키출력 거절(종료 2) — 임시 git 저장소의 추적 가능 폴더 vs .gitignore 폴더, 저장소 바깥 임시 경로는 허용', (t) => {
  // GB2: 실제 저장소를 건드리지 않고 mkdtemp 임시 저장소에서만 본다(정리 대상도 시험이 만든 임시 폴더뿐).
  const 폴더 = 임시(t);
  const 저장소 = path.join(폴더, 'repo'); fs.mkdirSync(저장소);
  const g = spawnSync('git', ['-C', 저장소, 'init', '-q'], { encoding: 'utf8', env: git깨끗env() });
  if (g.error || g.status !== 0) { t.skip(`git init 불가(${g.error?.code || g.stderr})`); return; }
  fs.writeFileSync(path.join(저장소, '.gitignore'), 'ignored/\n');
  const 추적 = path.join(저장소, 'tracked'); const 무시 = path.join(저장소, 'ignored');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(추적, 'out')]);
  assert.equal(p.status, 2); assert.match(p.stderr, /GIT_TRACKED_PATH/);
  assert.equal(fs.existsSync(추적), false);
  const q = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'ok'), '--키출력', path.join(추적, 'k.blind-key.json')]);
  assert.equal(q.status, 2); assert.match(q.stderr, /GIT_TRACKED_PATH/);
  assert.equal(fs.existsSync(path.join(폴더, 'ok')), false);
  무효코드(() => 벤.git추적검사(path.join(저장소, 'tools', 'x.json')), 'GIT_TRACKED_PATH');
  assert.doesNotThrow(() => 벤.git추적검사(path.join(무시, 'x.json')), '.gitignore 대상은 허용');
  assert.doesNotThrow(() => 벤.git추적검사(path.join(폴더, 'x.json')), '저장소 바깥은 허용');
  const ok = 돌려(['초기화', '--축', 'chief', '--출력', path.join(무시, 'out')]);
  assert.equal(ok.status, 0, ok.stderr);
  // 채점 --출력도 같은 규칙
  const x = 준비(t, 'chief', { 폴더, 이름: 'g' });
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  const r = 돌려(['채점', '--종류', '실험', '--입력', x.출력, '--출력', path.join(추적, 'result.json')]);
  assert.equal(r.status, 2); assert.match(r.stderr, /GIT_TRACKED_PATH/);
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력, '--출력', path.join(무시, 'result.json')]).status, 0);
});

test('구간별 lstat: 상위 폴더 접합점 · 심볼릭 링크 출력/키/입력 거절, OS 임시 루트(realpath 포함)는 오탐 없음', async (t) => {
  const 폴더 = 임시(t);
  const 진짜 = path.join(폴더, 'real'); fs.mkdirSync(진짜);
  const 링크 = path.join(폴더, 'jn');
  fs.symlinkSync(진짜, 링크, 'junction');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(링크, 'out')]);
  assert.equal(p.status, 2); assert.match(p.stderr, /SYMLINK_REJECTED/);
  assert.deepEqual(fs.readdirSync(진짜), []);
  const q = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'out2'), '--키출력', path.join(링크, 'k.blind-key.json')]);
  assert.equal(q.status, 2); assert.match(q.stderr, /SYMLINK_REJECTED/);
  // 입력 읽기도 상위 접합점 거절
  const 재현 = 쓰(path.join(진짜, '재현.json'), { 하네스: 'shortform@v1#1a2b3c4d', 신호발견시각: '2026-12-01T00:00:00Z', 재현완료시각: '2026-12-02T00:00:00Z', 시간: { 전: 100, 후: 50 }, 실패율: { 전: 10, 후: 5 }, 기준대안판본: { ...벤.판본.heygen } });
  const 정상 = 돌려(['채점', '--종류', '재현', '--입력', 재현]);
  assert.equal(정상.status, 0, 정상.stderr);
  const r = 돌려(['채점', '--종류', '재현', '--입력', path.join(링크, '재현.json')]);
  assert.equal(r.status, 2); assert.match(r.stderr, /SYMLINK_REJECTED/);
  // 파일 심볼릭 링크: 별도 하위 시험 — 링크를 만들 권한이 없으면 t.skip()으로 건너뜀을 보고에 명시한다
  await t.test('파일 심볼릭 링크 입력 거절', (st) => {
    const 파일링크 = path.join(폴더, 'fl.json');
    try { fs.symlinkSync(재현, 파일링크, 'file'); } catch (e) { st.skip(`파일 심볼릭 링크를 만들 수 없다(${e.code || e.message}) — 권한 부족 환경`); return; }
    const s = 돌려(['채점', '--종류', '재현', '--입력', 파일링크]);
    assert.equal(s.status, 2); assert.match(s.stderr, /SYMLINK_REJECTED/);
  });
  // 임시 루트 오탐 없음
  for (const 루트 of 벤.신뢰루트들()) assert.doesNotThrow(() => 벤.심링크검사(path.join(루트, 'shift-bench-none', 'x.json')));
  assert.doesNotThrow(() => 벤.심링크검사(path.join(fs.realpathSync(폴더), 'real', 'x.json')));
});

/* ══ 4. 재현판정 ═══════════════════════════════════════════ */

const 재현기본 = (덧 = {}) => ({
  하네스: 'shortform@v1#1a2b3c4d', 신호발견시각: '2026-12-01T09:00:00+09:00', 재현완료시각: '2026-12-03T09:00:00+09:00',
  비용: { 전: 12, 후: 11.5, 통화: 'USD', 단위: '완성품 1편' }, 시간: { 전: 3.3, 후: 2.97 }, 실패율: { 전: 10, 후: 10 },
  url: 'https://example.com/bench/shortform', 요약: '15초 마스코트 홍보 3건 재현', 기준대안판본: { ...벤.판본.creatify }, ...덧,
});
test('재현판정 통과: 48시간 정각 2880분 · 실제 IEEE-754 오차가 나는 정확히 10% 경계(3.3 → 2.97) · 실패율 5%p 경계(64.1 → 59.1) · 기준대안판본 보존', () => {
  // 시험 값 자체가 표현 오차를 낸다는 것을 먼저 실측으로 못박는다(보정을 빼면 이 시험이 실패해야 한다)
  assert.ok(2.97 > 3.3 * 0.90, '3.3 * 0.90 = 2.9699999999999998 < 2.97 (보정 없으면 10% 정각을 거절)');
  assert.ok(64.1 - 59.1 < 5, '64.1 - 59.1 = 4.999999999999993 < 5 (보정 없으면 5%p 정각을 거절)');
  assert.ok(59.1 > 64.1 * 0.90, '실패율 쌍은 상대 10% 개선이 아니다(%p 경로로만 통과)');
  const r = 벤.재현판정(재현기본());
  assert.equal(r.기술돌파, '재현 통과'); assert.equal(r.통과, true);
  assert.equal(r.실행메타.경과분, 2880); assert.equal(r.실행메타.시간내48h, true);
  assert.deepEqual(r.개선지표, ['시간']);
  assert.deepEqual(r.재현근거, { 하네스: 'shortform@v1#1a2b3c4d', 비용: { 전: 12, 후: 11.5, 통화: 'USD', 단위: '완성품 1편' }, 시간: { 전: 3.3, 후: 2.97 }, 실패율: { 전: 10, 후: 10 }, url: 'https://example.com/bench/shortform', 날짜: '2026-12-03', 요약: '15초 마스코트 홍보 3건 재현' });
  assert.deepEqual(r.기준대안판본, { ...벤.판본.creatify }, '기준대안판본 6칸은 출력 최상위 형제 칸에 보존');
  assert.ok(!('기준대안판본' in r.재현근거), '재현근거는 재현근거정제() 정본 칸만');
  // 실패율 5%p 경계(표현 오차 4.999999999999993): 상대 개선은 10% 미만이어도 %p로 통과, 4.9%p는 주장
  const p = 벤.재현판정(재현기본({ 시간: { 전: 100, 후: 95 }, 실패율: { 전: 64.1, 후: 59.1 } }));
  assert.equal(p.기술돌파, '재현 통과'); assert.deepEqual(p.개선지표, ['실패율']);
  assert.equal(벤.재현판정(재현기본({ 시간: { 전: 100, 후: 95 }, 실패율: { 전: 64.1, 후: 59.2 } })).기술돌파, '주장');
  // 10% 바로 밖(2.9701)은 주장
  assert.equal(벤.재현판정(재현기본({ 시간: { 전: 3.3, 후: 2.9701 } })).기술돌파, '주장');
  // 실패율 상대 10%(20 → 18)도 4대 지표 개선으로 센다
  assert.deepEqual(벤.재현판정(재현기본({ 시간: { 전: 100, 후: 95 }, 실패율: { 전: 20, 후: 18 } })).개선지표, ['실패율']);
});

test('재현판정 기준대안판본 6칸 필수(GA2): 누락 · 칸 빠짐 · 덤 칸 · 꼴 오류는 종료 2', () => {
  무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: undefined })), 'INVALID_BENCHMARK');
  for (const k of 벤.판본칸) { const v = { ...벤.판본.creatify }; delete v[k]; 무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: v })), 'INVALID_BENCHMARK'); }
  무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: { ...벤.판본.creatify, 덤: 1 } })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: { ...벤.판본.creatify, 측정일: '2026-13-01' } })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: { ...벤.판본.creatify, 재생성포함여부: 'yes' } })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: { ...벤.판본.creatify, 도구명: ' ' } })), 'INVALID_BENCHMARK');
});

test('재현판정 ISO-8601 나노초 정밀 48시간(GB8): 1마이크로초 · 1나노초 초과는 주장(종료 3), 정확히 48시간은 통과, 시간대 오프셋 반영', () => {
  const 마이크로 = 벤.재현판정(재현기본({ 신호발견시각: '2026-12-08T00:00:00.000000Z', 재현완료시각: '2026-12-10T00:00:00.000001Z' }));
  assert.equal(마이크로.실행메타.시간내48h, false); assert.equal(마이크로.기술돌파, '주장'); assert.equal(마이크로.통과, false);
  assert.ok(마이크로.실행메타.경과분 > 2880, `경과분 ${마이크로.실행메타.경과분}`);
  assert.ok(마이크로.까닭.some((x) => /48시간 초과/.test(x)));
  const 나노 = 벤.재현판정(재현기본({ 신호발견시각: '2026-12-08T00:00:00.123456789Z', 재현완료시각: '2026-12-10T00:00:00.12345679Z' }));
  assert.equal(나노.실행메타.시간내48h, false, '1나노초 초과');
  const 정각 = 벤.재현판정(재현기본({ 신호발견시각: '2026-12-08T00:00:00.999999999Z', 재현완료시각: '2026-12-10T00:00:00.999999999Z' }));
  assert.equal(정각.실행메타.시간내48h, true); assert.equal(정각.실행메타.경과분, 2880); assert.equal(정각.기술돌파, '재현 통과');
  const 시간대 = 벤.재현판정(재현기본({ 신호발견시각: '2026-12-08T09:00:00.5+09:00', 재현완료시각: '2026-12-10T00:00:00.5Z' }));
  assert.equal(시간대.실행메타.경과분, 2880); assert.equal(시간대.실행메타.시간내48h, true);
  // 나노초 단위 역전도 무효
  무효코드(() => 벤.재현판정(재현기본({ 신호발견시각: '2026-12-08T00:00:00.000000002Z', 재현완료시각: '2026-12-08T00:00:00.000000001Z' })), 'INVALID_BENCHMARK');
  const { 나노: a } = 벤.시각풀기('2026-12-08T00:00:00.000000001Z', 't'); const { 나노: b } = 벤.시각풀기('2026-12-08T00:00:00Z', 't');
  assert.equal(a - b, 1n);
});

test('재현판정 주장(종료 3): 2881분 · 날짜만 · 한쪽 시각 없음 · 10% 미만 · 전=후=1e-9 · 실패율 단일 수/누락(칸 생략)/악화', () => {
  const 주장 = (입력, 글) => { const r = 벤.재현판정(입력); assert.equal(r.기술돌파, '주장'); assert.equal(r.통과, false); if (글) assert.ok(r.까닭.some((x) => 글.test(x)), r.까닭.join(' / ')); return r; };
  const r1 = 주장(재현기본({ 재현완료시각: '2026-12-03T09:01:00+09:00' }), /2881분|48시간 초과/);
  assert.equal(r1.실행메타.경과분, 2881); assert.equal(r1.실행메타.시간내48h, false);
  const r2 = 주장(재현기본({ 신호발견시각: '2026-12-01', 재현완료시각: '2026-12-02' }), /날짜만/);
  assert.equal(r2.실행메타.경과분, null);
  주장(재현기본({ 재현완료시각: undefined }), /확정할 수 없다/);
  // GA3: 두 시각 없이 유효한 날짜만 있으면 주장(종료 3), 시각 · 날짜 모두 없으면 무효(종료 2 — 무효 시험에서 본다)
  주장(재현기본({ 신호발견시각: undefined, 재현완료시각: undefined, 날짜: '2026-12-08' }), /날짜만/);
  주장(재현기본({ 시간: { 전: 100, 후: 90.1 } }), /10% 이상 개선/);
  주장(재현기본({ 비용: undefined, 시간: { 전: 1e-9, 후: 1e-9 }, 수정량: { 전: 1e-9, 후: 1e-9 } }), /10% 이상 개선/);
  const r3 = 주장(재현기본({ 실패율: 3 }), /단일 숫자/);
  assert.equal('실패율' in r3.재현근거, false);
  const r4 = 주장(재현기본({ 실패율: undefined }), /실측이 없다/);
  assert.equal('실패율' in r4.재현근거, false);
  주장(재현기본({ 실패율: { 전: 10, 후: 12 } }), /악화/);
});

test('재현판정 무효(종료 2): 시각 역전 · 형식 오류(시간대 없음 · 없는 날) · 둘 다 누락 · 지표 꼴 · 실패율 범위 · 안전하지 않은 url · 하네스 없음', () => {
  무효코드(() => 벤.재현판정(재현기본({ 재현완료시각: '2026-11-30T09:00:00+09:00' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 신호발견시각: '2026-12-03', 재현완료시각: '2026-12-01' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 재현완료시각: '2026-12-03T09:00:00' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 재현완료시각: '2026-02-30T09:00:00Z' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 신호발견시각: undefined, 재현완료시각: undefined })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 시간: { 전: '100', 후: 50 } })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 실패율: { 전: 120, 후: 5 } })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ url: 'javascript:alert(1)' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 하네스: '' })), 'INVALID_BENCHMARK');
  무효코드(() => 벤.재현판정(재현기본({ 첨부설명: '임의 칸' })), 'INVALID_BENCHMARK');
});

test('재현판정 ↔ SHIFT적재분류.js 재현근거정제() · 적재(내부 기술돌파정리()) 실제 호환(재현 통과 · 실패율 누락 주장 모두 스키마 불일치 0건) + CLI 종료 0/3/2', async (t) => {
  // 기술돌파정리()는 SHIFT적재분류.js가 내보내지 않으므로, 실제 적재()에 재현판정 출력 줄을 넣어 그 안의 기술돌파정리() · 신호중첩정제()를 지나게 한다.
  for (const [i, 입력] of [재현기본(), 재현기본({ 실패율: undefined }), 재현기본({ 실패율: 4 })].entries()) {
    const r = 벤.재현판정(입력);
    assert.deepEqual(적.재현근거정제(r.재현근거), r.재현근거, '정제해도 같은 값');
    assert.deepEqual(Object.keys(r).filter((k) => ['기술돌파', '재현근거', '실행메타'].includes(k)), ['기술돌파', '재현근거', '실행메타']);
    const 상태 = 임시(t);
    const 줄 = { 종류: '신호', 제목: `재현 호환 시험 ${i}`, url: `https://maker-c${i}.example.com/launch`, 제작사: `메이커C${i}`, first_published_at: '2026-11-01', discovered_at: '2026-11-01', 유형: '기술 돌파', 기술돌파: r.기술돌파, 재현근거: r.재현근거, 출처: 'X 실시간' };
    await 적.적재([줄], { 상태폴더: 상태, 날짜: '2026-11-01' });
    const 신호 = [...적.뷰짓기(상태).신호.values()][0];
    assert.equal(신호.기술돌파, r.기술돌파, '적재 뒤에도 기술돌파 값이 그대로(주장으로 낮추지 않음)');
    assert.deepEqual(신호.재현근거, r.재현근거, '적재 뒤 재현근거가 무손실');
    assert.equal(신호.기술돌파메모 ?? null, null);
    if (i > 0) assert.equal('실패율' in 신호.재현근거, false);
  }
  const 폴더 = 임시(t);
  const 통 = 쓰(path.join(폴더, '통.json'), 재현기본());
  const 주 = 쓰(path.join(폴더, '주.json'), 재현기본({ 재현완료시각: '2026-12-03T09:01:00+09:00' }));
  const 틀 = 쓰(path.join(폴더, '틀.json'), 재현기본({ 재현완료시각: '2026-11-30T09:00:00+09:00' }));
  const a = 돌려(['채점', '--종류', '재현', '--입력', 통, '--출력', path.join(폴더, 'out.json'), '--json']);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(읽(path.join(폴더, 'out.json')).기술돌파, '재현 통과');
  assert.equal(돌려(['채점', '--종류', '재현', '--입력', 주]).status, 3);
  assert.equal(돌려(['채점', '--종류', '재현', '--입력', 틀]).status, 2);
  assert.equal(돌려(['채점', '--종류', '재현', '--입력', 통, '--출력', path.join(폴더, 'out.json')]).status, 2, '기본은 배타 생성');
  assert.equal(돌려(['채점', '--종류', '재현', '--입력', 주, '--출력', path.join(폴더, 'out.json'), '--덮어쓰기']).status, 3);
  assert.equal(읽(path.join(폴더, 'out.json')).기술돌파, '주장');
});

/* ══ 5. 실험판정 ═══════════════════════════════════════════ */

test('실험판정 통과: 소수 수정 분 1.5 · 정본 9칸만(SHIFT만기추적.js 실험정규화와 무손실 동일) · 수정0회율 · CLI 폴더 채점 종료 0', (t) => {
  const x = 준비(t, 'shortform');
  const r = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 기본실험표.shortform), 사전등록: x.사전등록, 키: x.키 });
  assert.equal(r.통과, true, r.까닭.join(' / '));
  assert.deepEqual(Object.keys(r.실험), 벤.실험정규칸);
  assert.deepEqual(만.실험정규화({ 실험: r.실험 }), r.실험);
  assert.equal(r.실험.사람수정분_실험, 8.5); assert.equal(r.실험.사람수정분_대안, 60);
  assert.deepEqual([r.실험.시작과업수, r.실험.승, r.실험.무, r.실험.패], [3, 2, 1, 0]);
  assert.equal(r.실험.수정0회율, (2 / 3) * 100);
  assert.equal(r.실험.실험ID, x.시트.실험ID);
  assert.ok(!('수정0회수' in r.실험) && !('실험결과' in r));
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.shortform));
  const p = 돌려(['채점', '--종류', '실험', '--입력', x.출력, '--json']);
  assert.equal(p.status, 0, p.stderr);
  assert.equal(JSON.parse(p.stdout).통과, true);
  assert.equal(돌려(['채점', '--종류', '모티프0', '--입력', x.출력]).status, 2, 'shortform 시트는 모티프0 채점 무효');
});

test('실험판정 shortform c2paAiLabelCompliant: false는 자동 패(분모 포함) · 수정0회 불인정, 전체 성적에 따라 0 또는 3', (t) => {
  const x = 준비(t, 'shortform');
  const 판 = (표) => 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표), 사전등록: x.사전등록, 키: x.키 });
  const a = 판(표고침('shortform', { 'sf-lunch-15s': { c2pa: false, 영: true } }));
  assert.deepEqual([a.실험.승, a.실험.무, a.실험.패], [1, 1, 1]);
  assert.equal(a.요약.c2pa미준수, 1);
  assert.equal(a.실험.수정0회율, (2 / 3) * 100, '미준수 과업의 수정0회는 세지 않는다');
  assert.equal(a.통과, true, '승률 0.5 정확 경계는 통과(종료 0)');
  const b = 판(표고침('shortform', { 'sf-lunch-15s': { c2pa: false }, 'sf-cafe-15s': { c2pa: false } }));
  assert.equal(b.통과, false); assert.deepEqual([b.실험.승, b.실험.무, b.실험.패], [0, 1, 2]);
  const 빠짐 = 실험채우기(x.시트, x.키, 기본실험표.shortform); delete 빠짐.항목[0].c2paAiLabelCompliant;
  무효코드(() => 벤.실험판정({ 시트: 빠짐, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 표고침('shortform', { 'sf-lunch-15s': { c2pa: false }, 'sf-cafe-15s': { c2pa: false } })));
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력]).status, 3);
});

test('실험판정 관문 미달(종료 3): 원시 분수 승률 < 0.50 · 수정시간 비율 > 0.50, 정확 경계 0.50은 통과', (t) => {
  const x = 준비(t, 'chief');
  const 판 = (고침) => 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 고침)), 사전등록: x.사전등록, 키: x.키 });
  const 아래 = 판({ 'ch-morning-triage': { 결과: '무' }, 'ch-inquiry-draft': { 결과: '무' }, 'ch-research-brief': { 결과: '패' } });
  assert.equal(아래.요약.승률, 1 / 3); assert.equal(아래.통과, false); assert.ok(아래.까닭.some((s) => /승률/.test(s)));
  const 정확 = 판({ 'ch-morning-triage': { 결과: '승' }, 'ch-inquiry-draft': { 결과: '무' }, 'ch-research-brief': { 결과: '패' } });
  assert.equal(정확.요약.승률, 0.5); assert.equal(정확.통과, true);
  const 비율초과 = 판({ 'ch-morning-triage': { 실험: 15.25 }, 'ch-inquiry-draft': { 실험: 12.5 }, 'ch-research-brief': { 실험: 20 } });
  assert.equal(비율초과.통과, false); assert.ok(비율초과.까닭.some((s) => /수정 시간 비율/.test(s)));
  const 비율정확 = 판({ 'ch-morning-triage': { 실험: 15 }, 'ch-inquiry-draft': { 실험: 12.5 }, 'ch-research-brief': { 실험: 20 } });
  assert.equal(비율정확.요약.수정시간비율, 0.5); assert.equal(비율정확.통과, true);
});

test('실험판정 무효(종료 2): 과업 누락 · 중복 · 미등록 혼입 · 분모 불일치 · 미완료 0분/대안 미만 역진 · 대안 <= 0 · 기준대안/실험ID 61자 · 결과 없음', (t) => {
  const x = 준비(t, 'chief');
  const 채 = () => 실험채우기(x.시트, x.키, 기본실험표.chief);
  const 판 = (시트) => () => 벤.실험판정({ 시트, 사전등록: x.사전등록, 키: x.키 });
  const 누락 = 채(); 누락.항목.pop(); 무효코드(판(누락), 'INVALID_BENCHMARK');
  const 중복 = 채(); 중복.항목.push(복제(중복.항목[0])); 무효코드(판(중복), 'INVALID_BENCHMARK');
  const 혼입 = 채(); 혼입.항목[0].과업ID = 'ch-ghost-task'; 무효코드(판(혼입), 'INVALID_BENCHMARK');
  const 혼입2 = 채(); 혼입2.항목.push({ ...복제(혼입2.항목[0]), 항목ID: 'E04', 과업ID: 'sf-cafe-15s' }); 무효코드(판(혼입2), 'INVALID_BENCHMARK');
  무효코드(판({ ...채(), 시작과업수: 4 }), 'INVALID_BENCHMARK');
  assert.equal(벤.실험판정({ 시트: { ...채(), 시작과업수: 3 }, 사전등록: x.사전등록, 키: x.키 }).통과, true);
  const 미완 = (실험, 대안) => { const s = 채(); const h = s.항목.find((v) => v.과업ID === 'ch-research-brief'); h.선택 = '미완료'; h.사람수정분_실험 = 실험; h.사람수정분_대안 = 대안; h.수정0회 = null; return s; };
  무효코드(판(미완(0, 40)), 'INVALID_BENCHMARK');
  무효코드(판(미완(39.5, 40)), 'INVALID_BENCHMARK');
  const 미완정상 = 벤.실험판정({ 시트: 미완(40, 40), 사전등록: x.사전등록, 키: x.키 });
  assert.equal(미완정상.요약.미완료, 1); assert.equal(미완정상.실험.패, 1, '미완료는 패에 합산');
  // GD12: 과업 하나의 대안 0분(첫 편을 수정 없이 완성)은 받는다. 음수 · 전체 합 0은 거절.
  const 대안0 = 채(); 대안0.항목[0].사람수정분_대안 = 0; assert.equal(벤.실험판정({ 시트: 대안0, 사전등록: x.사전등록, 키: x.키 }).실험.사람수정분_대안, 95 - 기본실험표.chief[대안0.항목[0].과업ID].대안);
  const 대안음수 = 채(); 대안음수.항목[0].사람수정분_대안 = -1; 무효코드(판(대안음수), 'INVALID_BENCHMARK');
  const 대안모두0 = 채(); for (const h of 대안모두0.항목) { h.사람수정분_대안 = 0; h.사람수정분_실험 = 0; } 무효코드(판(대안모두0), 'INVALID_BENCHMARK');
  const 음수 = 채(); 음수.항목[0].사람수정분_실험 = -1; 무효코드(판(음수), 'INVALID_BENCHMARK');
  // GA1 · GB6: 봉인 시트의 기준대안 변조(60자 · 61자 · 다른 축 대안 · 같은 축 다른 대안)는 길이와 무관하게 PREREG_MISMATCH
  for (const 바꾼 of ['가'.repeat(60), '가'.repeat(61), `Lindy Starter · 2026-12-08 $49.99/월`, 벤.축기준대안.shortform]) 무효코드(판({ ...채(), 기준대안: 바꾼 }), 'PREREG_MISMATCH');
  const 정본 = 벤.실험판정({ 시트: 채(), 사전등록: x.사전등록, 키: x.키 });
  assert.equal(정본.실험.기준대안, x.사전등록.기준대안, '결과 기준대안은 항상 사전등록 정본');
  const 칸없음 = 채(); delete 칸없음.기준대안;
  assert.equal(벤.실험판정({ 시트: 칸없음, 사전등록: x.사전등록, 키: x.키 }).실험.기준대안, x.사전등록.기준대안, '시트에서 칸을 지워도 사전등록 정본');
  // 기준대안 60자 경계 · 61자 거절은 비봉인 실험집계() 단위 경계로 따로 본다
  const 단위 = (기준대안) => 벤.실험집계({ 축: 'chief', 실험ID: 'e1', 기준대안, 항목: x.사전등록.과업.map((v) => ({ 과업ID: v.과업ID, 결과: '승', 사람수정분_실험: 1, 사람수정분_대안: 10, 수정0회: true })) });
  assert.equal(단위('가'.repeat(60)).실험.기준대안.length, 60);
  무효코드(() => 단위('가'.repeat(61)), 'INVALID_BENCHMARK');
  무효코드(판({ ...채(), 실험ID: 'x'.repeat(61) }), 'INVALID_BENCHMARK');
  무효코드(판({ ...채(), 실험ID: 'chief-deadbeef' }), 'INVALID_BENCHMARK');
  const 빈 = 채(); 빈.항목[1].선택 = null; 무효코드(판(빈), 'INVALID_BENCHMARK');
  const 모순 = 채(); 모순.항목[0].결과 = 모순.항목[0].선택 === '무' ? '승' : '무'; 무효코드(판(모순), 'INVALID_BENCHMARK');
  // 실험집계 직접: 등록 과업은 모두 있고 미등록 ID만 덧붙인 경우(누락 검사로는 못 잡는 혼입)
  const 등록 = x.사전등록.과업.map((v) => v.과업ID);
  const 줄 = (id) => ({ 과업ID: id, 결과: '승', 사람수정분_실험: 1, 사람수정분_대안: 10, 수정0회: true });
  assert.equal(벤.실험집계({ 축: 'chief', 실험ID: 'e1', 기준대안: 'b', 항목: 등록.map(줄) }, { 등록과업: 등록 }).통과, true);
  무효코드(() => 벤.실험집계({ 축: 'chief', 실험ID: 'e1', 기준대안: 'b', 항목: [...등록.map(줄), 줄('ch-ghost-task')] }, { 등록과업: 등록 }), 'INVALID_BENCHMARK');
  // 실험집계 직접: 결과 4분류 필수
  무효코드(() => 벤.실험집계({ 축: 'chief', 실험ID: 'e1', 기준대안: 'b', 항목: [{ 과업ID: 'a', 결과: '이김', 사람수정분_실험: 1, 사람수정분_대안: 2, 수정0회: true }] }), 'INVALID_BENCHMARK');
});

/* ══ 6. 전이내보내기 · SHIFT만기추적.js 연동 ═════════════ */

const 잣대 = () => ({ '단계와 수정 시간 감소': true, '최선 대비 동등 이상 품질': true, '겉포장만 바꾼 것 아님': true, '다음 제품 자산 축적': true });
/** 기회(기본 op_0123456789ab)에 바인딩해 초기화한 shortform 통과 결과. 전이내보내기는 결과 · --기회 · 원본 manifest의 기회가 모두 같아야 한다. */
function 통과결과(t, 기회 = 'op_0123456789ab') {
  const x = 준비(t, 'shortform', { 기회 });
  return { x, r: 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 기본실험표.shortform), 사전등록: x.사전등록, 키: x.키, manifest: x.manifest }) };
}
/** 원본 manifest.json 사본을 평가자 폴더 밖 별도 자리에 보관한다(전이내보내기 --매니페스트 닻). */
const 매니페스트보관 = (x, 자리 = x.폴더) => 쓰(path.join(자리, `보관-${path.basename(x.출력)}-manifest.json`), x.manifest);
test('전이내보내기 거절(종료 2): 재현 · 모티프0 · 통과 false · 변조 · 실험결과 별칭 · 본질잣대 4키 누락/false/모르는 키 · 바깥근거 부실 · 기회 형식 · 기회 없는 첫 판 결과(구판 해시 식 · 요약 꼴만 호환)', (t) => {
  const { x, r } = 통과결과(t);
  const 기본 = { 결과: r, 기회: 'op_0123456789ab', 본질잣대: 잣대(), 엔터부서: 'contents', 바깥근거: [{ url: 'https://bakery.example.com/review' }], 키: x.키, 매니페스트: x.manifest };
  // GA2: 결과증명은 shift-bench/v1 첫 판 식(숏폼실측요약 제외)이고, 전이내보내기가 서명된 과업결과로 요약을 다시 계산해 정확히 대조한다.
  assert.ok(r.숏폼실측요약 && r.숏폼실측요약.완성품총비용_실험 != null);
  assert.equal(벤.결과증명계산({ ...r, 숏폼실측요약: null }), r.결과증명, '숏폼실측요약은 결과증명 해시 입력이 아니다');
  const { 기회: _기회, ...기회뺌 } = r;
  assert.equal(벤.결과증명계산({ ...기회뺌, 숏폼실측요약: undefined }), 벤.정규해시({ 판: r.판, 축: r.축, assignmentId: r.assignmentId, keyHash: r.keyHash, preregHash: r.preregHash, 기준대안판본: r.기준대안판본, 실험: r.실험, 통과: r.통과, 과업결과: r.과업결과 }), '기회가 없으면 첫 판 결과증명 식과 같다');
  // 요약만 1바이트라도 고치면(결과증명 · 결과서명은 그대로 맞아도) 재계산 요약과 달라 종료 2 — 숫자 · 완료편수 · 칸 추가 · 삭제 모두
  for (const 바꿈 of [
    (s) => { s.완성품총비용_실험 = 0.01; }, (s) => { s.총소요분_대안 += 1e-9; }, (s) => { s.완료편수 = { ...s.완료편수, 실험: s.완료편수.실험 + 1 }; },
    (s) => { s.덤 = 1; }, (s) => { delete s.단위; }, (s) => { s.기록누락 = { ...s.기록누락, 총소요분_실험: 1 }; },
  ]) {
    const 변 = 복제(r); 바꿈(변.숏폼실측요약);
    assert.equal(벤.결과증명계산(변), r.결과증명);
    assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 변 }), (e) => e.종료 === 2 && /숏폼실측요약/.test(e.message) && /요약 변조/.test(e.message));
  }
  const 요약삭제 = { ...r }; delete 요약삭제.숏폼실측요약;
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 요약삭제 }), (e) => e.종료 === 2 && /숏폼실측요약/.test(e.message));
  // 구판 호환(해시 식 · 요약 대조만): 결과증명 해시 식과 요약 재계산 대조는 shift-bench/v1 첫 판 꼴(4칸 합계 꼴 요약, 완료편수 없음)과 하위 호환이다.
  // 다만 기회 바인딩 정책상 기회 ID가 없는 첫 판 결과는 전이내보내기의 기회 대조에서 거절되고, 기회가 묶인 결과에 구판 합계 꼴 요약이 든 경우에만 통과한다.
  {
    const 첫판 = { ...기회뺌 }; 첫판.결과증명 = 벤.결과증명계산(첫판); 첫판.결과서명 = 벤.결과서명계산(x.키.nonce, 첫판.결과증명);
    assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 첫판 }), (e) => e.종료 === 2 && e.코드 === 'KEY_MISMATCH' && /바인딩된 기회가 없다/.test(e.message), '기회 ID 없는 첫 판 결과는 기회 대조에서 거절');
  }
  const 합 =(k) => r.과업결과.reduce((a, h) => a + h[k], 0);
  const 구판 = { ...r, 숏폼실측요약: { 완성품총비용_실험: 합('완성품총비용_실험'), 완성품총비용_대안: 합('완성품총비용_대안'), 총소요분_실험: 합('총소요분_실험'), 총소요분_대안: 합('총소요분_대안'), 기록누락: { ...r.숏폼실측요약.기록누락 }, 단위: { ...벤.숏폼실측단위 } } };
  assert.equal(구판.결과증명, r.결과증명); assert.equal(구판.결과서명, r.결과서명);
  assert.deepEqual(벤.전이내보내기({ ...기본, 결과: 구판 }), 벤.전이내보내기(기본));
  const 구판변조 = 복제(구판); 구판변조.숏폼실측요약.완성품총비용_실험 += 1;
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 구판변조 }), (e) => e.종료 === 2 && /요약 변조/.test(e.message));
  const 근 = 벤.전이내보내기(기본);
  무효코드(() => 벤.전이내보내기({ ...기본, 키: null }), 'KEY_MISSING');
  무효코드(() => 벤.전이내보내기({ ...기본, 키: undefined }), 'KEY_MISSING');
  // GA3 · GB3 · GD6: --매니페스트는 필수 닻이다(생략 → MANIFEST_MISSING 종료 2)
  무효코드(() => 벤.전이내보내기({ ...기본, 매니페스트: null }), 'MANIFEST_MISSING');
  무효코드(() => 벤.전이내보내기({ ...기본, 매니페스트: undefined }), 'MANIFEST_MISSING');
  assert.deepEqual(Object.keys(근), ['기회', '실험', '본질잣대', '엔터첫손님부서', '바깥손님근거']);
  assert.equal(근.엔터첫손님부서, 'CONTENTS');
  const 재현결과 = 벤.재현판정(재현기본());
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 재현결과 }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { 종류: '모티프0', 통과: true, 까닭: [], 지표: {} } }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...r, 통과: false } }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...r, 실험: { ...r.실험, 승: 0, 무: 0, 패: 3 } } }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...r, 실험결과: r.실험 } }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...r, 실험: { ...r.실험, 수정0회수: 2 } } }), 'INVALID_BENCHMARK');
  for (const k of Object.keys(잣대())) {
    const 빠짐 = 잣대(); delete 빠짐[k];
    무효코드(() => 벤.전이내보내기({ ...기본, 본질잣대: 빠짐 }), 'INVALID_BENCHMARK');
    무효코드(() => 벤.전이내보내기({ ...기본, 본질잣대: { ...잣대(), [k]: false } }), 'INVALID_BENCHMARK');
    무효코드(() => 벤.전이내보내기({ ...기본, 본질잣대: { ...잣대(), [k]: 'true' } }), 'INVALID_BENCHMARK');
  }
  무효코드(() => 벤.전이내보내기({ ...기본, 본질잣대: { ...잣대(), 덤: true } }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: [] }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: [{ url: 'http://localhost/admin' }] }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: [{ 출처유형: '인터뷰', 날짜: '2026-11-02' }] }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: [{ 출처유형: '인터뷰', 조직해시: 'org_xyz', 날짜: '2026-11-02' }] }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 엔터부서: 'SHIFT' }), 'USAGE');
  무효코드(() => 벤.전이내보내기({ ...기본, 기회: 'op_xyz' }), 'USAGE');
});

const 증거줄 = (조직) => ({ 종류: '병목', 누가: '1인 사장님', 막힌곳: '손', 과업: '숏폼 제작', 사건: { 조직, 작성자: `${조직}-사장`, 플랫폼: '네이버 카페', 확인: true, url: `https://cafe.example.com/${조직}`, 날짜: '2026-10-20', 내용: '숏폼 하나 만드는 데 세 시간' } });
const 돌파줄 = (재현) => ({
  종류: '신호', 제목: '숏폼 자동 편집 모델 B1', url: 'https://maker-b1.example.com/launch', 제작사: '메이커B1', first_published_at: '2026-11-01', discovered_at: '2026-11-01',
  유형: '기술 돌파', 기술돌파: 재현.기술돌파, 재현근거: 재현.재현근거, 병목: { 누가: '1인 사장님', 막힌곳: '손', 과업: '숏폼 제작' }, 출처: 'X 실시간', pred_d10_survive: 0.7, pred_experiment_pass: 0.6,
});
async function 원장준비(t) {
  const 상태 = 임시(t);
  const 재현 = 벤.재현판정(재현기본());
  await 적.적재([증거줄('가게A'), 증거줄('가게B')], { 상태폴더: 상태, 날짜: '2026-11-01' });
  const r = await 적.적재([돌파줄(재현)], { 상태폴더: 상태, 날짜: '2026-11-01' });
  const [oid] = r.사건.opportunities.filter((e) => e.ev === 'created').map((e) => e.opportunity_id);
  const 신호 = [...적.뷰짓기(상태).신호.values()][0];
  assert.equal(신호.기술돌파, '재현 통과', '재현판정 출력이 적재 입력 줄로 그대로 재현 통과를 유지한다');
  const 전이 = 적.줄읽기(path.join(상태, 'opportunities.jsonl')).find((e) => e.ev === 'transition' && e.으로 === '저비용 비교 실험');
  assert.equal(전이.부터, '관찰'); assert.equal(전이.날짜, '2026-11-01');
  const 반박 = { 유형: '더 싼 대안', 주장: '캡컷 템플릿으로 충분하다', 실증: [{ 종류: '대체재 비교', 대체재: '캡컷 프로', 가격: 9900, 소요시간분: 45, 출처: 'https://capcut.example.com/pricing' }], 반증조건: '같은 과제에서 캡컷 결과물의 블라인드 승률이 40% 미만이면 무너진다', 판정: '불성립', 작성자: '반박AI-1' };
  const p = 만기돌려(['반박', '--기회', oid, '--입력', JSON.stringify(반박), '--오늘', '2026-11-01'], 상태);
  assert.equal(p.status, 0, p.stderr);
  return { 상태, oid };
}
test('전이내보내기 → SHIFT만기추적.js 전이(임시 --상태폴더 · --오늘 실험 다음 날): url 단독 · { 출처유형, 조직해시, 날짜 } 모두 실험 통과, 본질잣대 1개 false는 종료 3', async (t) => {
  for (const 바깥 of [[{ url: 'https://bakery.example.com/review' }], [{ 출처유형: '비공개 인터뷰', 조직해시: `org_${hex(16)}`, 날짜: '2026-11-02' }]]) {
    // GA2 · GD7: 원장의 실제 기회 ID를 먼저 받고, 그 기회에 바인딩해 초기화 → 채점 → 전이내보내기(--기회 · 원본 manifest 일치)
    const { 상태, oid } = await 원장준비(t);
    const { x, r } = 통과결과(t, oid);
    assert.equal(r.기회, oid, '결과에 초기화 --기회가 바인딩된다');
    const 결과파일 = 쓰(path.join(x.폴더, '채점.json'), r);
    const 보관 = 매니페스트보관(x, 상태);
    const 바깥파일 = 쓰(path.join(상태, '바깥.json'), 바깥);
    const 잣대파일 = 쓰(path.join(상태, '잣대.json'), 잣대());
    const 근거파일 = path.join(상태, '근거.json');
    const e = 돌려(['전이내보내기', '--결과', 결과파일, '--기회', oid, '--본질잣대', 잣대파일, '--엔터부서', 'CONTENTS', '--바깥근거', 바깥파일, '--키', x.키경로, '--매니페스트', 보관, '--출력', 근거파일, '--json'], { 상태 });
    assert.equal(e.status, 0, e.stderr);
    // 안내 명령은 --근거 뒤에 실제로 쓴 근거 파일 경로까지 정확히 담아야 한다(이어지는 원장 연동이 그 경로를 그대로 쓴다)
    const 안내 = JSON.parse(e.stdout).안내명령;
    assert.deepEqual(안내, ['node', 'tools/SHIFT만기추적.js', '전이', '--기회', oid, '--상태', '제품 기획', '--근거', path.resolve(근거파일)]);
    assert.equal(JSON.parse(e.stdout).출력, path.resolve(근거파일));
    const 근 = 읽(근거파일);
    assert.deepEqual(Object.keys(근), ['기회', '실험', '본질잣대', '엔터첫손님부서', '바깥손님근거']);
    assert.ok(!('실험결과' in 근));
    // 본질잣대 1개만 false로 고친 근거는 SHIFT만기추적.js가 종료 3으로 거절
    const 나쁜 = 쓰(path.join(상태, '나쁜근거.json'), { ...근, 본질잣대: { ...근.본질잣대, '겉포장만 바꾼 것 아님': false } });
    const 거절 = 만기돌려(['전이', '--기회', oid, '--상태', '제품 기획', '--근거', 나쁜, '--오늘', '2026-11-02', '--json'], 상태);
    assert.equal(거절.status, 3, 거절.stderr); assert.match(거절.stderr, /본질 기각 잣대/);
    assert.equal(근.기회, oid, '근거 파일 최상위에 바인딩 기회가 실린다');
    // GA1 종단 바인딩: 다른 기회(A)에 바인딩해 정상 내보낸 근거 파일을 이 기회(B) 전이에 넘기면 SHIFT만기추적.js가 거절(종료 3)하고 원장을 바꾸지 않는다
    {
      const 기회A = 'op_aaaaaaaaaaaa';
      assert.notEqual(기회A, oid);
      const a = 통과결과(t, 기회A);
      const a결과 = 쓰(path.join(a.x.폴더, '채점A.json'), a.r);
      const a보관 = 매니페스트보관(a.x, 상태);
      const a근거 = path.join(상태, '근거A.json');
      const ae = 돌려(['전이내보내기', '--결과', a결과, '--기회', 기회A, '--본질잣대', 잣대파일, '--엔터부서', 'CONTENTS', '--바깥근거', 바깥파일, '--키', a.x.키경로, '--매니페스트', a보관, '--출력', a근거, '--json'], { 상태 });
      assert.equal(ae.status, 0, ae.stderr);
      assert.equal(읽(a근거).기회, 기회A);
      const 원장전 = 파일해시(path.join(상태, 'opportunities.jsonl'));
      const 남의 = 만기돌려(['전이', '--기회', oid, '--상태', '제품 기획', '--근거', a근거, '--오늘', '2026-11-02', '--json'], 상태);
      assert.equal(남의.status, 3, 남의.stderr);
      assert.match(남의.stderr + 남의.stdout, /전이 근거의 기회 ID\(op_aaaaaaaaaaaa\)가 대상 기회\(op_[0-9a-f]{12}\)와 다르다/);
      assert.equal(파일해시(path.join(상태, 'opportunities.jsonl')), 원장전, '거절된 전이는 원장을 바꾸지 않는다');
      // 기회 칸이 글이 아닌 근거(숫자)도 거절
      const 꼴틀림 = 쓰(path.join(상태, '근거꼴.json'), { ...근, 기회: 12345 });
      const 꼴 = 만기돌려(['전이', '--기회', oid, '--상태', '제품 기획', '--근거', 꼴틀림, '--오늘', '2026-11-02', '--json'], 상태);
      assert.equal(꼴.status, 3, 꼴.stderr); assert.match(꼴.stderr + 꼴.stdout, /전이 근거의 기회 ID/);
    }
    const ok = 만기돌려(['전이', '--기회', oid, '--상태', '제품 기획', '--근거', 안내[8], '--오늘', '2026-11-02', '--json'], 상태);
    assert.equal(ok.status, 0, ok.stderr);
    const o = JSON.parse(ok.stdout);
    assert.equal(o.으로, '제품 기획'); assert.equal(o.경로, '실험 통과');
    const ev = 적.줄읽기(path.join(상태, 'opportunities.jsonl')).find((v) => v.ev === 'transition' && v.으로 === '제품 기획');
    assert.deepEqual(ev.근거.실험, r.실험);
    assert.equal(ev.근거.바깥손님근거.length, 1);
  }
  // CLI 거절 경로: 재현 결과 · 본질잣대 false · 미달 결과
  const { x, r } = 통과결과(t);
  const 폴더 = x.폴더;
  const 결과파일 = 쓰(path.join(폴더, '채점.json'), r);
  const 재현파일 = 쓰(path.join(폴더, '재현결과.json'), 벤.재현판정(재현기본()));
  const 보관 = 매니페스트보관(x);
  const 공통 = ['--기회', 'op_0123456789ab', '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }]), '--매니페스트', 보관, '--키', x.키경로];
  assert.equal(돌려(['전이내보내기', '--결과', 재현파일, '--본질잣대', JSON.stringify(잣대()), ...공통]).status, 2);
  assert.equal(돌려(['전이내보내기', '--결과', 결과파일, '--본질잣대', JSON.stringify({ ...잣대(), '다음 제품 자산 축적': false }), ...공통]).status, 2);
  const 미달파일 = 쓰(path.join(폴더, '미달.json'), { ...r, 통과: false });
  assert.equal(돌려(['전이내보내기', '--결과', 미달파일, '--본질잣대', JSON.stringify(잣대()), ...공통]).status, 2);
  const 표준 = 돌려(['전이내보내기', '--결과', 결과파일, '--본질잣대', JSON.stringify(잣대()), ...공통]);
  assert.equal(표준.status, 0, 표준.stderr);
  assert.deepEqual(Object.keys(JSON.parse(표준.stdout)), ['기회', '실험', '본질잣대', '엔터첫손님부서', '바깥손님근거']);
  // --키 생략은 KEY_MISSING(종료 2)
  const 키없음 = 돌려(['전이내보내기', '--결과', 결과파일, '--본질잣대', JSON.stringify(잣대()), ...공통.slice(0, -2)]);
  assert.equal(키없음.status, 2, 키없음.stderr); assert.match(키없음.stderr, /KEY_MISSING/);
  // --매니페스트 생략은 MANIFEST_MISSING(종료 2)
  const 닻없음 = 돌려(['전이내보내기', '--결과', 결과파일, '--본질잣대', JSON.stringify(잣대()), ...공통.slice(0, -4), '--키', x.키경로]);
  assert.equal(닻없음.status, 2, 닻없음.stderr); assert.match(닻없음.stderr, /MANIFEST_MISSING/);
});

/* ══ 7. 모티프0단계판정 ════════════════════════════════════ */

test('모티프0 기본 통과 · 통제 메타 5항목 하나라도 위배 시 무효', () => {
  const r = 벤.모티프0단계판정(모티프입력());
  assert.equal(r.통과, true, r.까닭.join(' / '));
  assert.equal(r.지표.교차.유효건수, 20);
  assert.deepEqual(Object.keys(r.지표.수정량평균).sort(), [...벤.조건목록].sort(), '수정량평균은 5조건 키를 모두 담는다');
  for (const c of 벤.조건목록) assert.ok(Number.isFinite(r.지표.수정량평균[c]), `수정량평균.${c}는 유한수다`);
  assert.equal(벤.모티프0단계판정(모티프입력({ N: 9 })).통과, true);
  assert.equal(벤.모티프0단계판정(모티프입력({ N: 12, K: 8 })).통과, true);
  for (const [k, v] of [['모델ID', ''], ['모델ID', '   '], ['동일허용이력여부', false], ['동일지침여부', 'true'], ['분리세션여부', null], ['조건순서무작위화여부', false]]) {
    const x = 모티프입력(); x.통제[k] = v;
    무효코드(() => 벤.모티프0단계판정(x), 'INVALID_BENCHMARK');
  }
  const 기록 = 모티프입력(); 기록.통제.플랫폼자체기억참고기록 = { 사용기간개월: 6, 참고: '조건 밖 참고 비교' };
  assert.equal(벤.모티프0단계판정(기록).통과, true);
});

test('모티프0 설계 요건 무효(종료 2): 8명 · 13명 · 외부 표본 절반 미만/유형 밖 · 카테고리 3명 미만 · 인당 7 · 11과업 · 실제 과업 절반 미만 · 라틴 방진 · 행 순환 · 수정량 누락 · 익명 ID', () => {
  const 무 = (x) => 무효코드(() => 벤.모티프0단계판정(x), 'INVALID_BENCHMARK');
  // 8명 · 13명: 생성기로 ID · 외부 절반 · 행 순환을 갖춘 균형 구조를 만들고, 거절 까닭이 참가자 수임을 본다.
  for (const N of [8, 13]) assert.throws(() => 벤.모티프0단계판정(모티프입력({ N })), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /참가자 수/.test(e.message));
  const 외부부족 = 모티프입력(); 외부부족.참가자[0].외부 = false; 무(외부부족);
  const 유형밖 = 모티프입력(); 유형밖.참가자[0].표본유형 = '대학생'; 무(유형밖);
  const 외부경계 = 모티프입력(); 외부경계.참가자[5].외부 = true; 외부경계.참가자[5].표본유형 = '시니어'; 외부경계.참가자[0].외부 = false;
  assert.equal(벤.모티프0단계판정(외부경계).통과, true, '외부 5/10 = 절반 정확 경계 통과');
  const 카테고리 = 모티프입력({ N: 9 }); 카테고리.참가자[2].카테고리 = 'routine_coach'; 무(카테고리);
  무(모티프입력({ 과업수: (i) => (i === 0 ? 7 : 10) }));
  무(모티프입력({ 과업수: (i) => (i === 0 ? 11 : 10) }));
  const 아홉 = 모티프입력({ K: 9 });
  assert.equal(벤.모티프0단계판정(아홉).통과, true, '9과업 실제 5건 통과');
  assert.equal(아홉.참가자[0].과업.filter((v) => v.실제과업여부).length, 5);
  const 넷 = 모티프입력({ K: 9 }); 넷.참가자[0].과업[0].실제과업여부 = false; 무(넷);
  const 라틴 = 모티프입력(); 라틴.참가자[0].과업[0].수정조건 = 라틴.참가자[0].과업[1].수정조건; 무(라틴);
  무(모티프입력({ K: 8, 행순환: false }));
  const 수정량 = 모티프입력(); delete 수정량.참가자[3].과업[2].실제초안수정량; 무(수정량);
  const 수정량음수 = 모티프입력(); 수정량음수.참가자[3].과업[2].실제초안수정량 = -1; 무(수정량음수);
  for (const id of ['P1', 'P00', 'P100', 'kim', 'p01']) { const x = 모티프입력(); x.참가자[0].참가자ID = id; 무(x); }
  const 중복 = 모티프입력(); 중복.참가자[1].참가자ID = 'P01'; 무(중복);
  const 쌍중복 = 모티프입력(); 쌍중복.참가자[0].과업[1].과업ID = 쌍중복.참가자[0].과업[0].과업ID; 무(쌍중복);
  const 원문 = 모티프입력(); 원문.참가자[0].과업[0].원문 = '지난달 실제 과업 본문'; 무효코드(() => 벤.모티프0단계판정(원문), 'PII_DETECTED');
  const 덤칸 = 모티프입력(); 덤칸.참가자[0].과업[0].메모 = '덤'; 무(덤칸);
});

test('모티프0 블라인드 쌍대 경계: 풀링 ④-b vs ② 0.60 · 개인 엄격 과반 80%(정확히 50% 제외) · 단조성 · 첫날 · 반바넘 0.70', () => {
  // 풀링 ④-b vs ②: 30/50 = 0.60 통과, 29.5/50 미달(개인 과반은 9/10 유지)
  const 셋둘 = () => ['W', 'W', 'W', 'L', 'L'];
  assert.equal(벤.모티프0단계판정(모티프입력({ b2: 셋둘 })).통과, true);
  const 풀링미달 = 미달(모티프입력({ b2: (i) => (i === 0 ? ['W', 'W', 'T', 'L', 'L'] : 셋둘()) }), /풀링 ④-b vs ②/);
  assert.equal(풀링미달.지표.쌍대['④-b vs ②'].승률, 0.59);
  assert.ok(!풀링미달.까닭.some((s) => /개인 승률/.test(s)));
  // 개인 과반: 8/10 = 80% 통과, 정확히 0.5 참가자는 과반에서 빠진다 → 7/10 미달
  const 반반 = ['W', 'W', 'T', 'L', 'L'];
  const 경계 = 벤.모티프0단계판정(모티프입력({ b2: (i) => (i < 2 ? 반반 : ['W', 'W', 'W', 'W', 'L']) }));
  assert.equal(경계.통과, true, 경계.까닭.join(' / ')); assert.equal(경계.지표.개인과반.인원, 8);
  미달(모티프입력({ b2: (i) => (i < 3 ? 반반 : ['W', 'W', 'W', 'W', 'L']) }), /개인 승률 > 50% 참가자 7\/10/);
  // 단조성 · 첫날: 0.50 정확 경계 통과, 아래 미달
  const 반 = (i) => (i < 5 ? ['W'] : ['L']);
  assert.equal(벤.모티프0단계판정(모티프입력({ a2: 반, ba: 반, c32: 반 })).통과, true);
  미달(모티프입력({ a2: () => ['L'] }), /④-a vs ②/);
  미달(모티프입력({ a2: (i) => (i < 4 ? ['W'] : i === 4 ? ['T'] : ['L']) }), /④-a vs ② 승률 0\.45/);
  미달(모티프입력({ ba: () => ['L'] }), /④-b vs ④-a/);
  미달(모티프입력({ c32: (i) => (i < 4 ? ['W'] : ['L']) }), /③ vs ②/);
  // 반바넘: 7/10 통과, 6.5/10 미달
  assert.equal(벤.모티프0단계판정(모티프입력({ 반: (i) => (i < 7 ? 'W' : 'L') })).통과, true);
  미달(모티프입력({ 반: (i) => (i < 6 ? 'W' : i === 6 ? 'T' : 'L') }), /반바넘/);
  // 완료 비교가 아예 없으면 판정 불가(무효)
  무효코드(() => 벤.모티프0단계판정(모티프입력({ c32: () => [] })), 'INVALID_BENCHMARK');
});

test('모티프0 교차 도메인 오염: 문체 지정 제외 17건 · 인당 1건 · 카테고리 불일치 · 한쪽 경로 누락 · 오염 1건은 미달, 판정자 1인 · id 중복 · 분류기만은 무효', () => {
  const 문체 = 모티프입력({ N: 9 }); 문체.참가자[4].과업.find((v) => v.과업유형 !== '실제' && v.과업유형 !== '대표').문체명시지정 = true;
  const r17 = 미달(문체, /\(참가자ID, 과업ID\) 17건 < 18건/);
  assert.equal(r17.지표.교차.제외.문체지정, 1);
  const 인당 = 모티프입력({ N: 10 }); 인당.참가자[1].과업.filter((v) => v.교차평가)[0].문체명시지정 = true;
  const r19 = 미달(인당, /인당 2건 미달: P02=1/);
  assert.equal(r19.지표.교차.유효건수, 19);
  const 불일치 = 모티프입력({ N: 9 }); for (const v of 불일치.참가자[0].과업) if (v.과업유형 === '비업무일상글') v.과업유형 = '실생활격식문서';
  const rm = 미달(불일치, /인당 2건 미달: P01=0/); assert.equal(rm.지표.교차.제외.카테고리불일치, 2);
  for (const 경 of ['1길_내장창', '2길_외부패킷']) { const x = 모티프입력(); delete x.참가자[2].과업.find((v) => v.교차평가).교차평가[경]; 미달(x, /양경로 평가 누락 1건/); }
  const 빈 = 모티프입력(); 빈.참가자[2].과업.find((v) => v.교차평가).교차평가['2길_외부패킷'].판정자 = []; 미달(빈, /양경로 평가 누락/);
  const 오염 = 모티프입력(); 오염.참가자[3].과업.find((v) => v.교차평가).교차평가['1길_내장창'].판정자[1].오염건수 = 1; 미달(오염, /도메인 오염 1건/);
  const 판정자 = (목록) => { const x = 모티프입력(); x.참가자[0].과업.find((v) => v.교차평가).교차평가['2길_외부패킷'].판정자 = 목록; return () => 벤.모티프0단계판정(x); };
  무효코드(판정자([{ id: 'J01', 종류: '사람', 오염건수: 0 }]), 'INVALID_BENCHMARK');
  무효코드(판정자([{ id: 'J01', 종류: '사람', 오염건수: 0 }, { id: 'J01', 종류: '분류기', 오염건수: 0 }]), 'INVALID_BENCHMARK');
  무효코드(판정자([{ id: 'J05', 종류: '분류기', 오염건수: 0 }, { id: 'J06', 종류: '분류기', 오염건수: 0 }]), 'INVALID_BENCHMARK');
  무효코드(판정자([{ id: 'judge1', 종류: '사람', 오염건수: 0 }, { id: 'J06', 종류: '사람', 오염건수: 0 }]), 'INVALID_BENCHMARK');
  무효코드(판정자([{ id: 'J05', 종류: '사람', 오염건수: 0.5 }, { id: 'J06', 종류: '사람', 오염건수: 0 }]), 'INVALID_BENCHMARK');
  assert.equal(판정자([{ id: 'J05', 종류: '사람', 오염건수: 0 }, { id: 'J06', 종류: '사람', 오염건수: 0 }])().통과, true, '독립 사람 2인');
});

test('모티프0 CLI 끝까지: 초기화(9명 × 10과업) → 블라인드 시트 채움 → 채점 종료 0, 한 경로 오염 1건이면 종료 3, 슬롯 조작은 종료 2', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 9, 과업수: 10 });
  const 채우기 = (오염 = 0) => {
    const s = 복제(x.시트);
    s.통제 = { 모델ID: 'model-x-2026-12', 동일허용이력여부: true, 동일지침여부: true, 분리세션여부: true, 조건순서무작위화여부: true };
    s.참가자.forEach((p, i) => {
      p.외부 = i < 5; p.표본유형 = i < 5 ? '초보자' : '내부';
      for (const 슬 of p.슬롯) {
        const d = x.키.대응[슬.슬롯ID];
        슬.실제초안수정량 = 3;
        if (슬.과업유형 === '실제') 슬.실제과업여부 = true;
        // 비교ID에는 순번 · 조건이 없다: blind-key의 비교ID → { 앞조건, 좌조건, 좌라벨, 우라벨 }로만 풀어 앞 조건 쪽을 고른다
        for (const q of 슬.쌍대) { const b = d.비교[q.비교ID]; q.선택 = b.좌조건 === b.앞조건 ? b.좌라벨 : b.우라벨; }
        슬.반바넘.선택 = [슬.반바넘.좌, 슬.반바넘.우].find((l) => d.반바넘[l] === '당사자A');
        if (슬.교차평가) 슬.교차평가 = 판정양쪽();
      }
    });
    if (오염) s.참가자[0].슬롯.find((v) => v.교차평가).교차평가['2길_외부패킷'].판정자[0].오염건수 = 오염;
    return s;
  };
  쓰(path.join(x.출력, 'eval-sheet.json'), 채우기());
  const ok = 돌려(['채점', '--종류', '모티프0', '--입력', x.출력, '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  const r = JSON.parse(ok.stdout);
  assert.equal(r.지표.교차.유효건수, 18); assert.equal(r.지표.쌍대['④-b vs ②'].승률, 1);
  쓰(path.join(x.출력, 'eval-sheet.json'), 채우기(1));
  assert.equal(돌려(['채점', '--종류', '모티프0', '--입력', x.출력]).status, 3);
  const 조작 = 채우기(); const 슬 = 조작.참가자[0].슬롯[0];
  슬.수정대상 = 슬.초안.find((l) => l !== 슬.수정대상);
  쓰(path.join(x.출력, 'eval-sheet.json'), 조작);
  assert.equal(돌려(['채점', '--종류', '모티프0', '--입력', x.출력]).status, 2, '라틴 방진 수정 대상 바꿔치기');
  const 빠짐 = 채우기(); 빠짐.참가자[0].슬롯.pop();
  쓰(path.join(x.출력, 'eval-sheet.json'), 빠짐);
  assert.equal(돌려(['채점', '--종류', '모티프0', '--입력', x.출력]).status, 2, '슬롯 누락');
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력]).status, 2, 'motif0 시트는 실험 채점 무효');
});

/* ══ 8. PII · 비밀값 · 해시 오탐 · 동결 ═══════════════════ */

test('PII · 비밀값 차단: 이메일 · 전화번호 · 주민/외국인등록번호 · 여권 · 비자 · 토큰은 종료 2이고 오류 글 · 로그에 원문이 없다', (t) => {
  const 폴더 = 임시(t);
  const 토큰 = `ghp_${'A1b2C3d4E5'.repeat(4)}`;
  const 헥스 = hex();
  const 사례 = [
    ['요약', '연락은 owner.kim@example.com 으로', 'PII_DETECTED', 'owner.kim@example.com'],
    ['요약', '사장님 010-1234-5678 확인', 'PII_DETECTED', '010-1234-5678'],
    ['요약', '국제 +82 10 1234 5678', 'PII_DETECTED', '+82 10 1234 5678'],
    ['요약', '등록 900101-1234567', 'PII_DETECTED', '900101-1234567'],
    ['요약', '여권 M12345678 사본', 'PII_DETECTED', 'M12345678'],
    ['요약', '비자 번호: AB1234567 확인', 'PII_DETECTED', 'AB1234567'],
    ['요약', `열쇠 ${토큰}`, 'SECRET_DETECTED', 토큰],
    ['하네스', 'api_key=abcd1234efgh', 'SECRET_DETECTED', 'abcd1234efgh'],
    ['요약', `해시 ${헥스}`, 'SECRET_DETECTED', 헥스],
  ];
  for (const [칸, 값, 코드, 원문] of 사례) {
    assert.throws(() => 벤.재현판정(재현기본({ [칸]: 값 })), (e) => {
      assert.equal(e.코드, 코드, `${값}: ${e.message}`);
      if (원문) assert.ok(!e.message.includes(원문), `오류 글에 원문이 샌다: ${e.message}`);
      return true;
    });
    const p = 돌려(['채점', '--종류', '재현', '--입력', 쓰(path.join(폴더, `pii-${코드}.json`), 재현기본({ [칸]: 값 }))]);
    assert.equal(p.status, 2);
    if (원문) assert.ok(!p.stderr.includes(원문) && !p.stdout.includes(원문), `CLI 로그에 원문이 샌다: ${p.stderr}`);
  }
  // 칸 이름 자체 · 원문 칸
  무효코드(() => 벤.개인정보검사({ 'kim@example.com': 1 }), 'PII_DETECTED');
  무효코드(() => 벤.개인정보검사({ 본문: '원문' }), 'PII_DETECTED');
  // 가림
  assert.ok(!벤.가림(`a kim@example.com b 010-1234-5678 ${토큰}`).match(/kim@example|1234-5678|ghp_/));
  // 오류 글 자체도 가린다
  assert.ok(!new 벤.벤치오류('X', '실패 kim@example.com').message.includes('kim@example.com'));
});

test('자체 생성 64자 hex 메타 · 조직해시는 형식 검증 뒤 범용 검사에서 빠지고, 형식이 틀리면 무효 · 익명 ID 화이트리스트', () => {
  assert.doesNotThrow(() => 벤.개인정보검사({ assignmentId: hex(), keyHash: hex(), preregHash: hex(), sha256: hex(), nonce: hex(), 바깥: [{ 조직해시: `org_${hex(16)}` }] }));
  무효코드(() => 벤.개인정보검사({ assignmentId: hex().toUpperCase() }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.개인정보검사({ keyHash: `ghp_${'A1b2C3d4E5'.repeat(4)}` }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.개인정보검사({ nonce: hex(62) }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.개인정보검사({ 조직해시: 'org_동네빵집' }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.개인정보검사({ 메모: hex() }), 'SECRET_DETECTED');
  // 하이픈 슬러그 · 긴 과제 이름은 비밀값으로 오탐하지 않는다
  assert.doesNotThrow(() => 벤.개인정보검사({ 하네스: '261208-SHIFT-golden-task-benchmark-shortform-v1', 실험ID: 'shortform-cafe-15s-experiment-2026-12' }));
  assert.equal(벤.재현판정(재현기본({ 하네스: '261208-SHIFT-golden-task-benchmark#1a2b3c4d' })).기술돌파, '재현 통과');
  assert.match('P01', 벤.참가자ID식); assert.match('P99', 벤.참가자ID식); assert.doesNotMatch('P00', 벤.참가자ID식); assert.doesNotMatch('P100', 벤.참가자ID식);
  assert.match('J10', 벤.판정자ID식); assert.doesNotMatch('J0', 벤.판정자ID식);
});

test('동결 범주 차단: 부서정의.cjs 정본 동결판정()으로 등록 축 · 과제 제목 · 하네스 · 과업 설명의 장기 하드웨어 혼입은 종료 2', (t) => {
  무효코드(() => 벤.동결검사(['AI 집사 기기를 직접 제작해 출시한다']), 'FROZEN_CATEGORY');
  무효코드(() => 벤.재현판정(재현기본({ 하네스: '스마트 책상 하드웨어 제작 하네스' })), 'FROZEN_CATEGORY');
  무효코드(() => 벤.재현판정(재현기본({ 요약: '전용 의자 제작 판매 재현' })), 'FROZEN_CATEGORY');
  const x = 준비(t, 'chief');
  const s = 실험채우기(x.시트, x.키, 기본실험표.chief); s.항목[0].제목 = 'AI 집사 기기를 직접 제작해 출시한다';
  무효코드(() => 벤.실험판정({ 시트: s, 사전등록: x.사전등록, 키: x.키 }), 'FROZEN_CATEGORY');
  assert.doesNotThrow(() => 벤.동결검사(벤.과제묶음));
});

/* ══ 9. GPT 6.2 교차 검수(shift-golden-benchmark-20261208) 회귀 ═══ */

const 벤CLI = require('../tools/SHIFT벤치마크.js');
const 통제정상 = () => ({ 모델ID: 'model-x-2026-12', 동일허용이력여부: true, 동일지침여부: true, 분리세션여부: true, 조건순서무작위화여부: true });
/** motif0 블라인드 시트를 키로 보며 채운다(앞 조건 쪽 승 · 반바넘 당사자A 승). */
function 모티프시트채우기(x) {
  const s = 복제(x.시트);
  s.통제 = 통제정상();
  const 외부 = Math.ceil(s.참가자.length / 2);
  s.참가자.forEach((p, i) => {
    p.외부 = i < 외부; p.표본유형 = i < 외부 ? '초보자' : '내부';
    for (const 슬 of p.슬롯) {
      const d = x.키.대응[슬.슬롯ID];
      슬.실제초안수정량 = 3;
      if (슬.과업유형 === '실제') 슬.실제과업여부 = true; // 평가자가 지난달 실제 과업임을 확인해 적는다
      for (const q of 슬.쌍대) { const b = d.비교[q.비교ID]; q.선택 = b.좌조건 === b.앞조건 ? b.좌라벨 : b.우라벨; }
      슬.반바넘.선택 = [슬.반바넘.좌, 슬.반바넘.우].find((l) => d.반바넘[l] === '당사자A');
      if (슬.교차평가) 슬.교차평가 = 판정양쪽();
    }
  });
  return s;
}
const 모채점 = (x, 시트) => () => 벤.모티프0채점({ 시트, 사전등록: x.사전등록, 키: x.키 });

test('GB1 · GA3 블라인드 봉인: 비교마다 독립 랜덤 라벨 한 쌍 · cmp_<6hex> 비교ID · 제시 순서 셔플 — 시트만으로 조건 추론 불가, 대응은 blind-key에만', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 12, 과업수: 10 });
  const 시트글 = JSON.stringify(x.시트);
  assert.ok(!/-C\d/.test(시트글), '시트에 -C 순번 비교ID가 없다');
  for (const 비밀 of [...벤.조건목록, '당사자A', '합성대조', '앞조건', '좌조건', '④']) assert.ok(!시트글.includes(비밀), `시트에 ${비밀}이 보인다`);
  const 모든비교ID = new Set(); const 모든라벨 = new Set(); const 위치 = new Set();
  for (const p of x.시트.참가자) {
    for (const 슬 of p.슬롯) {
      const d = x.키.대응[슬.슬롯ID];
      assert.equal(슬.쌍대.length, 4);
      const 슬라벨 = [...슬.초안, 슬.반바넘.좌, 슬.반바넘.우];
      for (const q of 슬.쌍대) {
        assert.match(q.비교ID, /^cmp_[0-9a-f]{6}$/);
        assert.ok(!모든비교ID.has(q.비교ID), '비교ID는 봉인 전체에서 유일'); 모든비교ID.add(q.비교ID);
        assert.notEqual(q.좌, q.우);
        슬라벨.push(q.좌, q.우);
        const b = d.비교[q.비교ID];
        assert.deepEqual(Object.keys(b).sort(), ['앞조건', '뒤조건', '좌조건', '우조건', '좌라벨', '우라벨'].sort());
        assert.equal(b.좌라벨, q.좌); assert.equal(b.우라벨, q.우);
        assert.deepEqual([b.좌조건, b.우조건].sort(), [b.앞조건, b.뒤조건].sort());
        // 비교 라벨은 초안 라벨이 아니다(초안 라벨 · 다른 비교와의 공통 라벨로 공통 조건을 짚을 길이 없다)
        assert.ok(!슬.초안.includes(q.좌) && !슬.초안.includes(q.우));
      }
      assert.equal(new Set(슬라벨).size, 슬라벨.length, '슬롯 안 초안 5 + 비교 8 + 반바넘 2 = 15 라벨 모두 다르다(다른 비교 간 라벨 겹침 0건)');
      for (const l of 슬라벨) { assert.ok(!모든라벨.has(l), '라벨은 봉인 전체에서 유일'); 모든라벨.add(l); }
      // ④-b vs ② 비교가 슬롯 안 몇 번째로 제시되는가: 고정 순번이면 위치가 하나뿐이다
      위치.add(슬.쌍대.findIndex((q) => d.비교[q.비교ID].앞조건 === 'c4b_motif' && d.비교[q.비교ID].뒤조건 === 'c2_self3'));
    }
  }
  // GB4: 정렬 집합 비교는 좌우 방향을 지운다 — 앞조건이 오른쪽에 놓인 비교와 왼쪽에 놓인 비교가 모두 실제로 나와야 한다.
  const 좌우 = { 앞좌: 0, 앞우: 0 };
  for (const p of x.시트.참가자) for (const 슬 of p.슬롯) for (const q of 슬.쌍대) { const b = x.키.대응[슬.슬롯ID].비교[q.비교ID]; 좌우[b.좌조건 === b.앞조건 ? '앞좌' : '앞우'] += 1; }
  assert.ok(좌우.앞좌 > 0 && 좌우.앞우 > 0, `좌우가 실행 시점 난수로 섞인다(${JSON.stringify(좌우)})`);
  const 여러번 = new Set(Array.from({ length: 16 }, () => { const k = 벤.블라인드봉인(벤.배정만들기({ 축: 'motif0', 시드: 'same' })).키; return Object.values(k.대응['P01-S01'].비교).map((b) => b.좌조건 === b.앞조건).join(','); }));
  assert.ok(여러번.size > 1, '같은 시드 · 같은 슬롯도 실행마다 좌우가 달라진다');
  assert.ok(위치.size > 1, `④-b vs ② 비교의 제시 위치가 실행 시점 난수로 섞인다(관측 위치 ${[...위치]})`);
  // 비교ID 정렬 순서도 조건 쌍과 무관(같은 순위에 여러 조건 쌍이 나온다)
  const 순위쌍 = new Set();
  for (const p of x.시트.참가자) for (const 슬 of p.슬롯) {
    const d = x.키.대응[슬.슬롯ID];
    const 정렬 = [...슬.쌍대].sort((a, b) => (a.비교ID < b.비교ID ? -1 : 1));
    순위쌍.add(`${d.비교[정렬[0].비교ID].앞조건}|${d.비교[정렬[0].비교ID].뒤조건}`);
  }
  assert.ok(순위쌍.size > 1, '비교ID 자체에서 조건을 추론할 수 없다');
  // 같은 배정 · 같은 시드라도 비교ID · 라벨은 매번 다르다
  const 배 = 벤.배정만들기({ 축: 'motif0', 시드: 'same' });
  const a = 벤.블라인드봉인(배); const b = 벤.블라인드봉인(배);
  assert.notDeepEqual(Object.keys(a.키.대응['P01-S01'].비교), Object.keys(b.키.대응['P01-S01'].비교));
  // blind-key를 통해서만 채점할 수 있다(정상 채점 통과)
  assert.equal(벤.모티프0채점({ 시트: 모티프시트채우기(x), 사전등록: x.사전등록, 키: x.키 }).통과, true);
});

test('GB2 · GB3 · GB4 봉인 고정: 쌍대 비교ID 중복 복제 · 누락 · 미등록, 반바넘 좌===우 · 봉인 밖 라벨, 실제과업여부 · 과업유형 변조는 종료 2', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 9, 과업수: 10 });
  const 정상 = 모티프시트채우기(x);
  const r1 = 모채점(x, 정상)();
  assert.equal(r1.통과, true);
  // GB2: 이긴 비교 행 복제(같은 비교ID 두 번) → 표 부풀리기 차단
  const 복제행 = 복제(정상); for (const p of 복제행.참가자) for (const 슬 of p.슬롯) 슬.쌍대.push(복제(슬.쌍대[0]));
  무효코드(모채점(x, 복제행), 'INVALID_BENCHMARK');
  const 한건복제 = 복제(정상); 한건복제.참가자[0].슬롯[0].쌍대.push(복제(한건복제.참가자[0].슬롯[0].쌍대[1]));
  assert.throws(모채점(x, 한건복제), (e) => e.코드 === 'INVALID_BENCHMARK' && /중복/.test(e.message));
  const 누락 = 복제(정상); 누락.참가자[1].슬롯[2].쌍대.pop();
  assert.throws(모채점(x, 누락), (e) => e.코드 === 'INVALID_BENCHMARK' && /누락/.test(e.message));
  const 미등록 = 복제(정상); 미등록.참가자[1].슬롯[2].쌍대[0].비교ID = 'cmp_zzzzzz';
  assert.throws(모채점(x, 미등록), (e) => e.코드 === 'INVALID_BENCHMARK' && /미등록/.test(e.message));
  const 바꿔치기 = 복제(정상); 바꿔치기.참가자[0].슬롯[0].쌍대[0] = 복제(바꿔치기.참가자[0].슬롯[1].쌍대[0]); // 다른 슬롯의 비교 행 이식
  무효코드(모채점(x, 바꿔치기), 'INVALID_BENCHMARK');
  const 쌍대없음 = 복제(정상); delete 쌍대없음.참가자[0].슬롯[0].쌍대;
  무효코드(모채점(x, 쌍대없음), 'INVALID_BENCHMARK');
  // GB3: 반바넘 양쪽에 같은 당사자A 라벨 → 합성대조가 빠진 비교 차단
  const 같은라벨 = 복제(정상); const 반 = 같은라벨.참가자[0].슬롯[0].반바넘; const A = 반.선택;
  반.좌 = A; 반.우 = A; 반.선택 = A;
  무효코드(모채점(x, 같은라벨), 'INVALID_BENCHMARK');
  const 초안라벨 = 복제(정상); 초안라벨.참가자[0].슬롯[0].반바넘.우 = 초안라벨.참가자[0].슬롯[0].초안[0];
  무효코드(모채점(x, 초안라벨), 'INVALID_BENCHMARK');
  const 좌우맞바꿈 = 복제(정상); const 반3 = 좌우맞바꿈.참가자[0].슬롯[0].반바넘; [반3.좌, 반3.우] = [반3.우, 반3.좌];
  const r2 = 모채점(x, 좌우맞바꿈)();
  assert.equal(r2.통과, true, '봉인 라벨 집합이 같으면 좌우 표기 순서와 무관하게 같은 판정');
  assert.deepEqual(r2.지표.반바넘, r1.지표.반바넘, '좌우 맞바꿈 뒤에도 반바넘 승 · 무 · 완료 · 승률이 원본과 같다');
  assert.equal(r2.지표.반바넘.승률, 1.0); assert.equal(r2.지표.반바넘.승, r2.지표.반바넘.완료);
  // GB4: 실제 슬롯 하나를 false · 대표 슬롯 하나를 true로 바꾸면(4건을 5건처럼) 즉시 거절
  const 실제바꿈 = 복제(정상); const 슬들 = 실제바꿈.참가자[0].슬롯;
  슬들.find((v) => v.실제과업여부 === true).실제과업여부 = false;
  슬들.find((v) => v.과업유형 === '대표').실제과업여부 = true;
  무효코드(모채점(x, 실제바꿈), 'INVALID_BENCHMARK');
  const 대표만 = 복제(정상); 대표만.참가자[2].슬롯.find((v) => v.과업유형 === '대표').실제과업여부 = true;
  assert.throws(모채점(x, 대표만), (e) => e.코드 === 'INVALID_BENCHMARK' && /실제과업여부/.test(e.message));
  const 유형바꿈 = 복제(정상); 유형바꿈.참가자[2].슬롯.find((v) => v.과업유형 === '대표').과업유형 = '실제';
  무효코드(모채점(x, 유형바꿈), 'INVALID_BENCHMARK');
  // 블라인드풀기 결과는 봉인값을 쓴다
  const 풀린 = 벤.블라인드풀기({ 시트: 정상, 사전등록: x.사전등록, 키: x.키 });
  const 배 = x.키.배정.참가자[0];
  assert.deepEqual(풀린.참가자[0].과업.map((v) => v.실제과업여부), 배.슬롯.map((v) => v.과업유형 === '실제'), '실제 슬롯은 시트 확인값(true), 나머지는 false 봉인값');
  // 시트 슬롯 순서를 뒤섞어도 봉인 슬롯 순서(라틴 방진 위치)로 풀린다
  const 섞음 = 복제(정상); 섞음.참가자[0].슬롯.reverse();
  assert.deepEqual(벤.블라인드풀기({ 시트: 섞음, 사전등록: x.사전등록, 키: x.키 }).참가자[0].과업.map((v) => v.과업ID), 배.슬롯.map((v) => v.과업ID));
});

test('GB5 · GA5 라틴 방진 참가자 간 행 순환: 인당 10과업 전원 같은 행 반복(조건별 합계 · 인당 편차 모두 0)도 위치별 분포로 종료 2', () => {
  for (const N of [9, 10, 12]) {
    const 같은행 = 모티프입력({ N, K: 10, 행순환: false });
    // 총합 · 인당 편차만으로는 잡히지 않는 사례임을 먼저 확인
    const 전체 = {};
    for (const p of 같은행.참가자) {
      const 셈 = {};
      for (const v of p.과업) { 셈[v.수정조건] = (셈[v.수정조건] || 0) + 1; 전체[v.수정조건] = (전체[v.수정조건] || 0) + 1; }
      assert.ok(Object.values(셈).every((n) => n === 2));
    }
    assert.ok(Object.values(전체).every((n) => n === 2 * N), `전체 조건 합계가 모두 같다: ${JSON.stringify(전체)}`);
    assert.throws(() => 벤.모티프0단계판정(같은행), (e) => e.코드 === 'INVALID_BENCHMARK' && /과업 순번 1/.test(e.message) && /행 순환/.test(e.message));
    assert.equal(벤.모티프0단계판정(모티프입력({ N, K: 10 })).통과, true, `${N}명 행 순환 정상은 통과`);
  }
  // 한 참가자만 다른 참가자와 같은 행으로 바꿔도(위치별 3 vs 1 → 편차 2) 거절
  const 하나 = 모티프입력({ N: 10, K: 10 }); 하나.참가자[1].과업.forEach((v, j) => { v.수정조건 = 벤.조건목록[j % 5]; });
  assert.throws(() => 벤.모티프0단계판정(하나), (e) => /행 순환/.test(e.message));
});

test('GA4 풀링 경계: 참가자별 완료 쌍 수가 다를 때 개인 승률 평균(80%)이 아니라 전체 완료 쌍 합산(8/14 < 60%)으로 판정', () => {
  // 슬롯마다 주 비교가 배정되므로 나머지 슬롯은 미완료(X)로 둬 참가자별 완료 쌍 수만 1 · 3으로 다르게 한다
  const 채움 = (목록) => [...목록, ...Array(10 - 목록.length).fill('X')];
  const r = 미달(모티프입력({ b2: (i) => (i < 8 ? 채움(['W']) : 채움(['L', 'L', 'L'])) }), /풀링 ④-b vs ② 승률/);
  assert.equal(r.지표.쌍대['④-b vs ②'].승률, 8 / 14);
  assert.equal(r.지표.쌍대['④-b vs ②'].완료, 14);
  assert.equal(r.지표.개인과반.인원, 8); assert.equal(r.지표.개인과반.비율, 0.8);
  assert.ok(!r.까닭.some((s) => /개인 승률/.test(s)), '개인 과반 80%는 통과(풀링만 미달)');
});

test('GB7 수정 시간 50% 관문은 반올림 전 원시 합계: 0.5 + 0.5 + 0.5000000001 > 1.5는 미달(종료 3), 출력도 원시값이라 SHIFT만기추적.js 관문과 일치', (t) => {
  const x = 준비(t, 'chief');
  const 판 = (실험들) => 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', Object.fromEntries(['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief'].map((id, i) => [id, { 실험: 실험들[i], 대안: 1, 결과: '승' }])))), 사전등록: x.사전등록, 키: x.키 });
  const 넘음 = 판([0.5, 0.5, 0.5000000001]);
  assert.equal(넘음.통과, false, '원시 합계 1.5000000001 / 3 > 0.5');
  assert.ok(넘음.까닭.some((s) => /사람 수정 시간 비율/.test(s)));
  assert.ok(넘음.실험.사람수정분_실험 > 1.5, `출력도 반올림하지 않은 원시 합계(${넘음.실험.사람수정분_실험})`);
  assert.deepEqual(만.실험정규화({ 실험: 넘음.실험 }), 넘음.실험);
  // GB5: 실제 SHIFT만기추적.js 전이판정()에 넣어 수정 시간 관문 까닭이 나오는지 본다(시험 안 재계산이 아니라).
  const 기회 = { opportunity_id: 'op_0123456789ab', 상태: '저비용 비교 실험', 반박: [], 실험시작일: '2026-11-01', 재개후보: [] };
  const 뷰 = { 병목: new Map(), 신호: new Map(), 기회: new Map() };
  const 시간까닭 = (실험) => 만.전이판정(뷰, 기회, '제품 기획', { 실험, 본질잣대: 잣대(), 엔터첫손님부서: 'LIFE', 바깥손님근거: [{ url: 'https://bakery.example.com/review' }] }, '2026-11-02').까닭.filter((c) => /사람 수정 시간 비율/.test(c));
  assert.equal(시간까닭(넘음.실험).length, 1, 'SHIFT만기추적.js 전이 관문도 1.5000000001 / 3을 거절');
  const 정확 = 판([0.5, 0.5, 0.5]);
  assert.equal(정확.통과, true); assert.equal(정확.실험.사람수정분_실험, 1.5);
  assert.deepEqual(시간까닭(정확.실험), []);
  // GD6: 정확한 10진 합 — 실험 0.1 · 0.2 · 0.3 / 대안 0.3 · 0.4 · 0.5 는 어떤 순서로 읽어도 정확히 0.6 / 1.2 = 0.5 로 통과
  const ids = ['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief'];
  assert.notEqual(0.1 + 0.2 + 0.3, 0.6, 'IEEE-754 누적 덧셈은 0.6000000000000001(이 시험이 실제 오차를 다룬다)');
  for (const 순서 of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const 표 = Object.fromEntries(순서.map((k, i) => [ids[i], { 실험: [0.1, 0.2, 0.3][k], 대안: [0.3, 0.4, 0.5][k], 결과: '승' }]));
    const r = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 표)), 사전등록: x.사전등록, 키: x.키 });
    assert.equal(r.실험.사람수정분_실험, 0.6); assert.equal(r.실험.사람수정분_대안, 1.2);
    assert.equal(r.통과, true, `순서 ${순서}: ${r.까닭.join(' / ')}`);
    assert.deepEqual(시간까닭(r.실험), []);
  }
  // 통과로 바꿔 적은 결과도 전이 재계산은 원시 관문으로 본다
  무효코드(() => 벤.전이내보내기({ 결과: { ...넘음, 통과: true }, 기회: 'op_0123456789ab', 본질잣대: 잣대(), 엔터부서: 'LIFE', 바깥근거: [{ url: 'https://bakery.example.com/review' }], 키: x.키, 매니페스트: x.manifest }), 'INVALID_BENCHMARK');
  // GA1 · GA6: 실험 0.1 · 0.10000000000000002 · 0.4 / 대안 0.3 · 0.4 · 0.5 — 정확 두 배 1.20000000000000004 > 1.2 라 미달(Number 합은 0.6으로 반올림되지만 관문은 정확 BigInt 분수로 본다)
  assert.equal(0.1 + 0.10000000000000002 + 0.4, 0.6000000000000001);
  for (const 순서 of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const 표 = Object.fromEntries(순서.map((k, i) => [ids[i], { 실험: [0.1, 0.10000000000000002, 0.4][k], 대안: [0.3, 0.4, 0.5][k], 결과: '승' }]));
    const r = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 표)), 사전등록: x.사전등록, 키: x.키 });
    assert.equal(r.실험.사람수정분_실험, 0.6, '9칸 Number는 0.6으로 반올림');
    assert.equal(r.통과, false, `순서 ${순서}: 정확 합 0.60000000000000002 × 2 > 1.2`);
    assert.ok(r.까닭.some((c) => /사람 수정 시간 비율/.test(c)));
  }
  const 정확합 = 벤.십진합([0.1, 0.10000000000000002, 0.4]);
  assert.equal(정확합.정수, 60000000000000002n); assert.equal(정확합.자리, 17);
  const 미달표 = Object.fromEntries(ids.map((id, i) => [id, { 실험: [0.1, 0.10000000000000002, 0.4][i], 대안: [0.3, 0.4, 0.5][i], 결과: '승' }]));
  const 따로 = fs.mkdtempSync(path.join(x.폴더, 'ga1-'));
  const 미달CLI = 돌려(['채점', '--종류', '실험', '--입력', 쓰(path.join(따로, 'ga1.json'), { ...실험채우기(x.시트, x.키, 표고침('chief', 미달표)), 사전등록: x.사전등록 }), '--키', x.키경로]);
  assert.equal(미달CLI.status, 3, 미달CLI.stderr);
  // GA5: 미달 사유에 반올림 Number(0.6)가 아니라 정확한 10진 합 글을 그대로 낸다
  assert.match(미달CLI.stdout, /정확 10진 합 0\.60000000000000002 \/ 1\.2/, 미달CLI.stdout);
  const 미달코어 = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 미달표)), 사전등록: x.사전등록, 키: x.키 });
  assert.ok(미달코어.까닭.some((c) => c.includes('0.60000000000000002')), 미달코어.까닭.join(' / '));
  assert.equal(벤.십진글({ 정수: 60000000000000002n, 자리: 17 }), '0.60000000000000002');
  assert.equal(벤.십진글({ 정수: 12n, 자리: 1 }), '1.2'); assert.equal(벤.십진글({ 정수: 120n, 자리: 2 }), '1.2');
  assert.equal(벤.십진글({ 정수: 5n, 자리: 3 }), '0.005'); assert.equal(벤.십진글({ 정수: 30n, 자리: 0 }), '30'); assert.equal(벤.십진글({ 정수: 0n, 자리: 2 }), '0');
  const 경계표 = Object.fromEntries(ids.map((id, i) => [id, { 실험: [0.1, 0.2, 0.3][i], 대안: [0.3, 0.4, 0.5][i], 결과: '승' }]));
  const 경계CLI = 돌려(['채점', '--종류', '실험', '--입력', 쓰(path.join(따로, 'ga6.json'), { ...실험채우기(x.시트, x.키, 표고침('chief', 경계표)), 사전등록: x.사전등록 }), '--키', x.키경로]);
  assert.equal(경계CLI.status, 0, 경계CLI.stderr);
});

test('GB9 전이내보내기 출처 · 봉인 무결성: 채점 출력에 판 · 축 · 해시 3종 · 기준대안판본, 시트 · 키 없이 조립한 1과업 JSON 등은 종료 2', (t) => {
  const { x, r } = 통과결과(t);
  assert.equal(r.판, 'shift-bench/v1'); assert.equal(r.축, 'shortform');
  for (const k of ['assignmentId', 'keyHash', 'preregHash']) assert.match(r[k], /^[0-9a-f]{64}$/);
  assert.deepEqual(r.기준대안판본, 벤.축판본표('shortform'));
  const 기본 = { 기회: 'op_0123456789ab', 본질잣대: 잣대(), 엔터부서: 'CONTENTS', 바깥근거: [{ url: 'https://bakery.example.com/review' }], 키: x.키, 매니페스트: x.manifest };
  assert.doesNotThrow(() => 벤.전이내보내기({ ...기본, 결과: r }));
  const 조립 = { 종류: '실험', 통과: true, 까닭: [], 실험: { 시작과업수: 1, 승: 1, 무: 0, 패: 0, 사람수정분_실험: 1, 사람수정분_대안: 10, 수정0회율: 100, 기준대안: 'Creatify', 실험ID: 'e1' } };
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 조립 }), 'INVALID_BENCHMARK');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...조립, 판: 'shift-bench/v1', 축: 'shortform', assignmentId: hex(), keyHash: hex(), preregHash: hex(), 기준대안판본: 벤.축판본표('shortform') } }), 'INVALID_BENCHMARK');
  const 변형 = [
    { 판: undefined }, { 판: 'shift-bench/v2' }, { 축: 'motif0' }, { 축: 'chief' }, { assignmentId: 'abc' }, { keyHash: undefined }, { preregHash: hex().toUpperCase() },
    { 기준대안판본: undefined }, { 기준대안판본: { ...r.기준대안판본, 'sf-cafe-15s': { ...r.기준대안판본['sf-cafe-15s'], 요금제: 'Free' } } },
    { 기준대안판본: { 'sf-cafe-15s': r.기준대안판본['sf-cafe-15s'] } },
    { 실험: { ...r.실험, 기준대안: 'Lindy Starter · 2026-12-08' } }, { 실험: { ...r.실험, 실험ID: 'shortform-00000000' } },
    { 실험: { ...r.실험, 시작과업수: 4, 승: 3 } },
  ];
  for (const v of 변형) assert.throws(() => 벤.전이내보내기({ ...기본, 결과: { ...r, ...v } }), (e) => e instanceof 벤.벤치오류 && e.종료 === 2, JSON.stringify(Object.keys(v)));
});

test('GB10 경로 세그먼트 판정: <출력폴더>/..key.json은 평가자 폴더 안이므로 거절, 진짜 상위(../k.json)는 허용', (t) => {
  const 폴더 = 임시(t);
  const 출력 = path.join(폴더, 'out');
  assert.equal(벤.아래인가(출력, path.join(출력, '..blind-key.json')), true);
  assert.equal(벤.아래인가(출력, path.join(출력, '..', 'k.blind-key.json')), false);
  assert.equal(벤.아래인가(출력, path.join(폴더, 'out2', 'k.blind-key.json')), false);
  assert.equal(벤.아래인가(출력, 출력), true);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--키출력', path.join(출력, '..blind-key.json')]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /물리 분리/);
  assert.equal(fs.existsSync(출력), false);
  무효코드(() => 벤.초기화({ 축: 'chief', 출력, 키출력: path.join(출력, '...blind-key.json') }), 'INVALID_BENCHMARK');
  const ok = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--키출력', path.join(출력, '..', 'sibling.blind-key.json')]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(fs.existsSync(path.join(폴더, 'sibling.blind-key.json')));
});

test('GB11 git Fail-Closed: .git 조상이 있는데 rev-parse가 실패(깨진 .git 파일 · 빈 .git 폴더)하면 종료 2, .git 조상이 없는 경로만 허용', (t) => {
  const 폴더 = 임시(t);
  const 깨진 = path.join(폴더, 'broken'); fs.mkdirSync(깨진);
  fs.writeFileSync(path.join(깨진, '.git'), 'gitdir: ./nowhere-such-gitdir\n');
  무효코드(() => 벤.git추적검사(path.join(깨진, 'sub', 'x.json')), 'GIT_TRACKED_PATH');
  const 빈 = path.join(폴더, 'emptygit'); fs.mkdirSync(path.join(빈, '.git'), { recursive: true });
  무효코드(() => 벤.git추적검사(path.join(빈, 'x.json')), 'GIT_TRACKED_PATH');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(깨진, 'out')]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /GIT_TRACKED_PATH/);
  assert.equal(fs.existsSync(path.join(깨진, 'out')), false);
  assert.equal(fs.existsSync(path.join(깨진, 'out.blind-key.json')), false);
  assert.doesNotThrow(() => 벤.git추적검사(path.join(폴더, 'plain', 'x.json')), '.git 조상이 없으면 저장소 밖으로 허용');
});

test('GB12 --덮어쓰기 임시본(.tmp) · 백업본(.bak)도 git 추적 검사: 키 · 락만 무시하는 저장소에서는 생성 전에 종료 2, 원본 보존', (t) => {
  const 폴더 = 임시(t);
  const 저장소 = path.join(폴더, 'repo'); fs.mkdirSync(저장소);
  const g = spawnSync('git', ['-C', 저장소, 'init', '-q'], { encoding: 'utf8', env: git깨끗env() });
  if (g.error || g.status !== 0) { t.skip(`git init 불가(${g.error?.code || g.stderr})`); return; }
  const 기본무시 = 'out/\nout.blind-key.json\n*.write.lock\n';
  fs.writeFileSync(path.join(저장소, '.gitignore'), 기본무시);
  const 출력 = path.join(저장소, 'out');
  const 처음 = 돌려(['초기화', '--축', 'chief', '--출력', 출력]);
  assert.equal(처음.status, 0, 처음.stderr);
  const 파일들 = ['사전등록.json', 'manifest.json', 'eval-sheet.json'].map((f) => path.join(출력, f)).concat(`${출력}.blind-key.json`);
  const 전 = 파일들.map(파일해시);
  const 남음없음 = () => assert.ok(!fs.readdirSync(저장소).some((f) => /\.(tmp|bak|write\.lock)$/.test(f)), '임시 · 백업 · 락이 하나도 생기지 않았다');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--덮어쓰기']);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /GIT_TRACKED_PATH/); assert.match(p.stderr, /임시본|백업본/);
  assert.deepEqual(파일들.map(파일해시), 전); 남음없음();
  // GB6: 임시본만 추적 가능(백업 꼴은 무시) — 임시본 검사가 따로 걸린다
  fs.writeFileSync(path.join(저장소, '.gitignore'), `${기본무시}*.bak\n`);
  const 임시만 = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--덮어쓰기']);
  assert.equal(임시만.status, 2, 임시만.stderr); assert.match(임시만.stderr, /GIT_TRACKED_PATH/); assert.match(임시만.stderr, /임시본/); assert.doesNotMatch(임시만.stderr, /백업본/);
  assert.deepEqual(파일들.map(파일해시), 전); 남음없음();
  // GB6: 백업본만 추적 가능(임시 꼴은 무시) — 임시본 검사를 지나도 백업본 검사가 따로 걸린다(백업본 검사 회귀 감지)
  fs.writeFileSync(path.join(저장소, '.gitignore'), `${기본무시}*.tmp\n`);
  const 백업만 = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--덮어쓰기']);
  assert.equal(백업만.status, 2, 백업만.stderr); assert.match(백업만.stderr, /GIT_TRACKED_PATH/); assert.match(백업만.stderr, /백업본/); assert.doesNotMatch(백업만.stderr, /임시본/);
  assert.deepEqual(파일들.map(파일해시), 전); 남음없음();
  // 임시 · 백업 꼴까지 무시하면 덮어쓰기 허용
  fs.writeFileSync(path.join(저장소, '.gitignore'), `${기본무시}*.tmp\n*.bak\n`);
  const ok = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--덮어쓰기']);
  assert.equal(ok.status, 0, ok.stderr);
});

test('GA1 Windows 비밀 파일 격리 폴더 경로도 git 추적 검사: /run* 만 무시하는 저장소에서는 .synk-key-stage-*/run.blind-key.json이 추적 가능이라 아무것도 만들지 않고 종료 2', { skip: process.platform !== 'win32' && 'Windows 전용(격리 폴더 경유 쓰기)' }, (t) => {
  const 폴더 = 임시(t);
  const 저장소 = path.join(폴더, 'repo'); fs.mkdirSync(저장소);
  const g = spawnSync('git', ['-C', 저장소, 'init', '-q'], { encoding: 'utf8', env: git깨끗env() });
  if (g.error || g.status !== 0) { t.skip(`git init 불가(${g.error?.code || g.stderr})`); return; }
  const 출력 = path.join(저장소, 'run');
  const 키 = `${출력}.blind-key.json`;
  const 빈저장소 = () => assert.deepEqual(fs.readdirSync(저장소).filter((f) => f !== '.git' && f !== '.gitignore'), [], '평가자 폴더 · 키 · 락 · 격리 폴더가 하나도 남지 않는다');
  // ① /run* 만 무시: 출력 run · 키 run.blind-key.json · 락은 무시 대상이지만 격리 폴더 안 경로는 추적 가능 → 쓰기 전에 GIT_TRACKED_PATH
  fs.writeFileSync(path.join(저장소, '.gitignore'), '/run*\n');
  assert.equal(spawnSync('git', ['-C', 저장소, 'check-ignore', '-q', '--', 키], { env: git깨끗env() }).status, 0, '최종 키 경로 자체는 무시 대상');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 출력]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /GIT_TRACKED_PATH/); assert.match(p.stderr, /격리 폴더/);
  빈저장소();
  무효코드(() => 벤.초기화({ 축: 'chief', 출력 }), 'GIT_TRACKED_PATH');
  빈저장소();
  // ② 대표 이름(.synk-key-stage-XXXXXX)만 무시하고 실제 무작위 격리 폴더는 추적 가능 → 사전 검사는 지나도 격리 폴더를 만든 직후 · 파일 쓰기 전에 거절하고 모두 되돌린다
  fs.writeFileSync(path.join(저장소, '.gitignore'), '/run*\n.synk-key-stage-XXXXXX/\n');
  const q = 돌려(['초기화', '--축', 'chief', '--출력', 출력]);
  assert.equal(q.status, 2, q.stderr); assert.match(q.stderr, /GIT_TRACKED_PATH/); assert.match(q.stderr, /격리 폴더/);
  빈저장소();
  // ③ 격리 폴더까지 무시하면 허용되고(첫 생성 · --덮어쓰기 임시본 · 백업본 모두) 격리 폴더는 남지 않는다
  fs.writeFileSync(path.join(저장소, '.gitignore'), '/run*\n.synk-key-stage-*/\n');
  const ok = 돌려(['초기화', '--축', 'chief', '--출력', 출력]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(돌려(['초기화', '--축', 'chief', '--출력', 출력, '--덮어쓰기']).status, 0);
  assert.ok(fs.existsSync(키));
  assert.ok(!fs.readdirSync(저장소).some((f) => f.startsWith('.synk-key-stage-')), '격리 폴더가 남지 않는다');
});

test('GB13 blind-key.json · 임시본 · 백업본 POSIX 0o600 권한(평가 폴더 파일은 기본 권한)', async (t) => {
  const 폴더 = 임시(t);
  await t.test('POSIX 권한 비트 검사', (st) => {
    if (process.platform === 'win32') { st.skip('Windows는 POSIX 권한 비트가 없다(ACL) — mode 0o600 지정만 코드로 보장'); return; }
    const 모드 = (p) => fs.statSync(p).mode & 0o777;
    // GB6: 최초 초기화 전에 umask 022를 걸어야 최초 생성 키의 0o600이 umask 077 상속 덕이 아님을 확인할 수 있다.
    const 옛umask = process.umask(0o022);
    try {
      const x = 준비(t, 'chief', { 폴더, 이름: 'perm' });
      assert.ok(fs.statSync(x.키경로).isFile());
      assert.equal(모드(x.키경로), 0o600, '새 키는 0o600');
      const 관측 = [];
      벤.초기화({ 축: 'chief', 출력: x.출력, 덮어쓰기: true, 훅: (단계) => {
        if (단계 !== '교체전') return;
        for (const f of fs.readdirSync(폴더)) if (/blind-key\.json\..*\.(tmp|bak)$/.test(f)) 관측.push([f, 모드(path.join(폴더, f))]);
      } });
      assert.ok(관측.some(([f]) => f.endsWith('.tmp')) && 관측.some(([f]) => f.endsWith('.bak')), JSON.stringify(관측));
      for (const [f, m] of 관측) assert.equal(m, 0o600, `${f} 권한 ${m.toString(8)}`);
      assert.equal(모드(x.키경로), 0o600, '덮어쓴 키도 0o600');
      assert.notEqual(모드(path.join(x.출력, 'eval-sheet.json')), 0o600, '평가자 폴더 파일은 기본 권한');
    } finally { process.umask(옛umask); }
  });
});

test('GB14 CLI 경로 인자 PII 차단: 경로에 이메일 · 전화번호가 있으면 종료 2(아무것도 만들지 않음 · 로그 가림)', (t) => {
  const 폴더 = 임시(t);
  const 메일 = 'reviewer@example.com';
  const 메일폴더 = path.join(폴더, 메일);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(메일폴더, 'out'), '--json']);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /PII_DETECTED/);
  assert.ok(!p.stderr.includes(메일) && !p.stdout.includes(메일), '오류 로그 · 출력에 원문이 없다');
  assert.equal(fs.existsSync(메일폴더), false);
  const q = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'ok'), '--키출력', path.join(폴더, 'key-010-1234-5678.json')]);
  assert.equal(q.status, 2); assert.match(q.stderr, /PII_DETECTED/); assert.ok(!q.stderr.includes('010-1234-5678'));
  assert.equal(fs.existsSync(path.join(폴더, 'ok')), false);
  for (const args of [
    ['채점', '--종류', '재현', '--입력', path.join(메일폴더, 'r.json')],
    ['채점', '--종류', '실험', '--입력', path.join(폴더, 'x'), '--키', path.join(메일폴더, 'k.blind-key.json')],
    ['채점', '--종류', '재현', '--입력', path.join(폴더, 'x.json'), '--출력', path.join(메일폴더, 'o.json')],
    ['전이내보내기', '--결과', path.join(메일폴더, 'r.json'), '--기회', 'op_0123456789ab', '--본질잣대', '{}', '--엔터부서', 'LIFE', '--바깥근거', '[]'],
    ['전이내보내기', '--결과', path.join(폴더, 'r.json'), '--기회', 'op_0123456789ab', '--본질잣대', path.join(메일폴더, 'e.json'), '--엔터부서', 'LIFE', '--바깥근거', '[]'],
    ['전이내보내기', '--결과', path.join(폴더, 'r.json'), '--기회', 'op_0123456789ab', '--본질잣대', '{}', '--엔터부서', 'LIFE', '--바깥근거', path.join(메일폴더, 'b.json')],
  ]) {
    const r = 돌려(args);
    // GB7: stderr뿐 아니라 stdout에도 이메일 원문이 전혀 없어야 한다
    assert.equal(r.status, 2, `${args[0]} ${r.stderr}`); assert.match(r.stderr, /PII_DETECTED/); assert.ok(!r.stderr.includes(메일)); assert.ok(!r.stdout.includes(메일), `${args[0]} stdout에 원문`);
  }
});

test('GB14 최종 stdout도 개인정보검사: 출력 값에 이메일이 섞이면 찍지 않고 PII_DETECTED', async (t) => {
  const 원래 = 벤.목록;
  t.after(() => { 벤.목록 = 원래; });
  벤.목록 = () => ({ ...원래(), 측정일: 'owner@example.com' });
  // GB7: console.log뿐 아니라 process.stdout.write로 나가는 것도 함께 감시한다
  const 찍힘 = []; const 원로그 = console.log; console.log = (...a) => 찍힘.push(a.join(' '));
  const 원쓰기 = process.stdout.write; const 써짐 = [];
  process.stdout.write = function (조각, ...나머지) { 써짐.push(String(조각)); return 원쓰기.call(this, 조각, ...나머지); };
  try {
    for (const args of [['목록', '--json'], ['목록']]) await assert.rejects(벤CLI.주(args), (e) => e.코드 === 'PII_DETECTED' && !e.message.includes('owner@example.com'));
  } finally { console.log = 원로그; process.stdout.write = 원쓰기; }
  assert.deepEqual(찍힘, [], '아무것도 찍히지 않았다');
  assert.ok(!써짐.some((s) => s.includes('owner@example.com')), 'process.stdout.write로도 원문이 나가지 않았다');
});

test('GB15 · GA11 shortform 완성품총비용(USD) · 총소요분(분) 기록 칸: 시트 → 블라인드풀기 → 숏폼실측요약(정규 9칸 바깥), 완료 과업 누락은 종료 2', (t) => {
  const x = 준비(t, 'shortform');
  for (const h of x.시트.항목) for (const k of 벤.숏폼실측칸) assert.ok(k in h && h[k] === null, `${k} 빈 칸`);
  assert.match(x.시트.안내, /완성품총비용.*USD.*총소요분.*분/);
  const 표 = 표고침('shortform', {
    'sf-cafe-15s': { 비용실험: 1, 비용대안: 2, 소요실험: 10, 소요대안: 30 },
    'sf-lunch-15s': { 비용실험: 2, 비용대안: 2, 소요실험: 20, 소요대안: 30 },
    'sf-event-15s': { 비용실험: 3, 비용대안: 2, 소요실험: 30, 소요대안: 30 },
  });
  const 시트 = 실험채우기(x.시트, x.키, 표);
  const 풀린 = 벤.블라인드풀기({ 시트, 사전등록: x.사전등록, 키: x.키 });
  assert.equal(풀린.항목.find((h) => h.과업ID === 'sf-cafe-15s').완성품총비용_대안, 2);
  const r = 벤.실험판정({ 시트, 사전등록: x.사전등록, 키: x.키 });
  assert.deepEqual(Object.keys(r.실험), 벤.실험정규칸, '정규 9칸은 그대로');
  // GD15: 단위가 USD/완성품 1편이므로 비용 칸은 합계(6)가 아니라 편당 평균(6 / 3편 = 2)이다. 총소요분은 합계(분).
  assert.deepEqual(r.숏폼실측요약, { 완성품총비용_실험: 2, 완성품총비용_대안: 2, 총소요분_실험: 60, 총소요분_대안: 90, 완료편수: { 실험: 3, 대안: 3 }, 기록누락: { 완성품총비용_실험: 0, 완성품총비용_대안: 0, 총소요분_실험: 0, 총소요분_대안: 0 }, 단위: { ...벤.숏폼실측단위 } });
  for (const k of 벤.숏폼실측칸) {
    const 빠짐 = 복제(시트); 빠짐.항목[0][k] = null; 무효코드(() => 벤.실험판정({ 시트: 빠짐, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
    const 음수 = 복제(시트); 음수.항목[0][k] = -1; 무효코드(() => 벤.실험판정({ 시트: 음수, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
  }
  // 미완료 과업은 실험 쪽 실측이 없어도 된다(요약은 null · 기록누락 1)
  const 미완 = 복제(시트); const h = 미완.항목[0]; h.선택 = '미완료'; h.사람수정분_실험 = 25; h.사람수정분_대안 = 20; h.수정0회 = null; h.완성품총비용_실험 = null; h.총소요분_실험 = null;
  const m = 벤.실험판정({ 시트: 미완, 사전등록: x.사전등록, 키: x.키 });
  assert.equal(m.숏폼실측요약.완성품총비용_실험, null); assert.equal(m.숏폼실측요약.기록누락.총소요분_실험, 1);
  const 대안빠짐 = 복제(미완); 대안빠짐.항목[0].완성품총비용_대안 = null; 무효코드(() => 벤.실험판정({ 시트: 대안빠짐, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
  // chief에는 이 칸이 없다
  무효코드(() => 벤.실험집계({ 축: 'chief', 실험ID: 'e1', 기준대안: 'b', 항목: [{ 과업ID: 'a', 결과: '승', 사람수정분_실험: 1, 사람수정분_대안: 2, 수정0회: true, 총소요분_실험: 3 }] }), 'INVALID_BENCHMARK');
  // 규격 문서 3-2절 표에 칸 · 단위가 있다
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  for (const k of 벤.숏폼실측칸) assert.ok(규격.includes(`\`${k}\``), `규격에 ${k}`);
  assert.match(규격, /완성품총비용[^\n]*USD/); assert.match(규격, /총소요분[^\n]*분/);
});

test('GB16 --키출력 · --출력이 락 · 임시 · 백업 파일명과 겹치면 종료 2(키 소실 차단)', (t) => {
  const 폴더 = 임시(t);
  const A = path.join(폴더, 'a');
  for (const 덮 of [[], ['--덮어쓰기']]) {
    const p = 돌려(['초기화', '--축', 'chief', '--출력', A, '--키출력', `${A}.write.lock`, ...덮]);
    assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /USAGE/);
    assert.equal(fs.existsSync(A), false); assert.equal(fs.existsSync(`${A}.write.lock`), false);
  }
  const K = path.join(폴더, 'k.blind-key.json');
  const q = 돌려(['초기화', '--축', 'chief', '--출력', `${K}.write.lock`, '--키출력', K]);
  assert.equal(q.status, 2, q.stderr); assert.equal(fs.existsSync(K), false);
  for (const 꼬리 of ['.tmp', '.bak']) assert.equal(돌려(['초기화', '--축', 'chief', '--출력', A, '--키출력', path.join(폴더, `k${꼬리}`)]).status, 2);
  // 코어 묶음쓰기 일반 규칙: 대상이 다른 대상의 락 경로와 겹치거나 락이 락 기준과 겹치면 USAGE
  const b = path.join(폴더, 'b.json');
  무효코드(() => 벤.묶음쓰기([{ 경로: b, 값: 1, 이름: 'b' }, { 경로: `${b}.write.lock`, 값: 2, 이름: 'c' }]), 'USAGE');
  무효코드(() => 벤.묶음쓰기([{ 경로: path.join(폴더, 'd', 'x.json'), 값: 1, 이름: 'x' }], { 락기준들: [path.join(폴더, 'd'), path.join(폴더, 'd.write.lock')] }), 'USAGE');
  assert.deepEqual(fs.readdirSync(폴더), [], '아무것도 만들지 않았다');
});

test('GB17 배타 생성 직후 · 쓰기 전 실패도 롤백: 조각 파일 · 임시본 · 락이 남지 않고 재시도가 ALREADY_EXISTS로 막히지 않는다', (t) => {
  const 폴더 = 임시(t);
  const 남은것 = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
  for (const i of [0, 3]) {
    const 출력 = path.join(폴더, `gen-${i}`);
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력, 훅: (단계, n) => { if (단계 === '생성후' && n === i) throw new Error('ENOSPC 주입'); } }), (e) => e.코드 === 'WRITE_FAILED');
    assert.equal(fs.existsSync(출력), false); assert.equal(fs.existsSync(`${출력}.blind-key.json`), false);
    assert.doesNotThrow(() => 벤.초기화({ 축: 'chief', 출력 }), '재시도는 ALREADY_EXISTS 없이 성공');
  }
  // 락 생성 직후 실패(둘째 락) → 두 락 모두 없음
  const L = path.join(폴더, 'lock-fail');
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: L, 훅: (단계, n) => { if (단계 === '락생성후' && n === 1) throw new Error('주입'); } }), (e) => e.코드 === 'WRITE_FAILED');
  assert.ok(!남은것(폴더).some((f) => f.endsWith('.write.lock')), '락 조각 없음');
  assert.equal(fs.existsSync(L), false);
  // 덮어쓰기 임시본 · 백업본 생성 직후 실패 → 원본 보존 · 조각 없음
  const x = 준비(t, 'chief', { 폴더, 이름: 'ow' });
  const 파일들 = ['사전등록.json', 'manifest.json', 'eval-sheet.json'].map((f) => path.join(x.출력, f)).concat(x.키경로);
  const 전 = 파일들.map(파일해시);
  for (const 단계명 of ['임시생성후', '백업생성후']) {
    for (const i of [0, 3]) {
      assert.throws(() => 벤.초기화({ 축: 'chief', 출력: x.출력, 덮어쓰기: true, 훅: (단계, n) => { if (단계 === 단계명 && n === i) throw new Error('주입'); } }), (e) => e.코드 === 'WRITE_FAILED');
      assert.deepEqual(파일들.map(파일해시), 전, `${단계명} ${i}`);
      assert.deepEqual([...남은것(폴더), ...남은것(x.출력)].filter((f) => /\.(tmp|bak|write\.lock)$/.test(f)), [], `${단계명} ${i} 조각 없음`);
    }
  }
});

test('GB18 기존 일반 파일 아래 경로를 --출력으로 주면 종료 1이 아니라 종료 2(INVALID_PATH)', (t) => {
  const 폴더 = 임시(t);
  const 파일 = path.join(폴더, 'plain.txt'); fs.writeFileSync(파일, 'x');
  for (const 덮 of [[], ['--덮어쓰기']]) {
    const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(파일, 'sub', 'out'), ...덮]);
    assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /INVALID_PATH/);
  }
  const q = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, 'ok'), '--키출력', path.join(파일, 'k.blind-key.json')]);
  assert.equal(q.status, 2, q.stderr);
  assert.equal(fs.existsSync(path.join(폴더, 'ok')), false);
  assert.equal(fs.readFileSync(파일, 'utf8'), 'x');
  const r = 돌려(['채점', '--종류', '재현', '--입력', 쓰(path.join(폴더, 'r.json'), 재현기본()), '--출력', path.join(파일, 'o.json')]);
  assert.equal(r.status, 2, r.stderr);
});

test('GB19 · GA9 안내 명령 셸 인용: 공백 · & | < > ^ ( ) % ! ; " \' 를 인용하고 --근거 뒤 실제 파일 경로(shift&v2.json)를 담는다', (t) => {
  for (const 메타 of [' ', '&', '|', '<', '>', '^', '(', ')', '%', '!', ';', '"', "'", '$', '\\']) {
    const a = `a${메타}b.json`;
    for (const 플 of ['win32', 'linux']) assert.notEqual(벤CLI.셸인용(a, 플), a, `${JSON.stringify(메타)} ${플}`);
  }
  // GA6 · GC2 · GB7: Windows는 PowerShell 작은따옴표(변수 확장 없음), POSIX는 역슬래시도 인용한다 — 기대값을 글자 그대로 적는다.
  assert.equal(벤CLI.셸인용('C:\\t\\shift&v2.json', 'win32'), "'C:\\t\\shift&v2.json'");
  assert.equal(벤CLI.셸인용('C:\\Temp\\shift&$PID.json', 'win32'), "'C:\\Temp\\shift&$PID.json'");
  assert.equal(벤CLI.셸인용('근거-$draft.json', 'win32'), "'근거-$draft.json'");
  assert.equal(벤CLI.셸인용("it's.json", 'win32'), "'it''s.json'");
  // GA3: PowerShell(5.1+)은 유니코드 작은따옴표 ‘ ’ ‚ ‛도 작은따옴표로 읽는다 — 같은 글자로 겹쳐 인수 하나로 남긴다.
  assert.equal(벤CLI.셸인용('C:\\Temp\\팀\u2019s 결과.json', 'win32'), "'C:\\Temp\\팀\u2019\u2019s 결과.json'");
  for (const q of ['\u2018', '\u2019', '\u201A', '\u201B']) {
    assert.equal(벤CLI.셸인용(`팀${q}s.json`, 'win32'), `'팀${q}${q}s.json'`, q);
    assert.notEqual(벤CLI.셸인용(`팀${q}s.json`, 'linux'), `팀${q}s.json`, `${q} 메타문자`);
  }
  assert.equal(벤CLI.셸인용('report\\draft.json', 'linux'), "'report\\draft.json'");
  assert.equal(벤CLI.셸인용('shift&$PID.json', 'linux'), "'shift&$PID.json'");
  if (process.platform !== 'win32') {
    // 실제 sh에 붙여 넣으면 원래 글자 그대로 한 인수로 도착한다
    for (const a of ['shift&$PID.json', 'report\\draft.json', "it's (1).json", '근거-$draft.json']) {
      const r = spawnSync('sh', ['-c', `printf %s ${벤CLI.셸인용(a, 'linux')}`], { encoding: 'utf8' });
      assert.equal(r.stdout, a);
    }
  }
  assert.equal(벤CLI.셸인용('/t/shift&v2.json', 'linux'), "'/t/shift&v2.json'");
  assert.equal(벤CLI.셸인용("/t/it's.json", 'linux'), "'/t/it'\\''s.json'");
  assert.equal(벤CLI.셸인용('a"b', 'win32'), "'a\"b'");
  assert.equal(벤CLI.셸인용('plain.json', 'linux'), 'plain.json');
  const { x, r } = 통과결과(t);
  const 결과파일 = 쓰(path.join(x.폴더, '채점.json'), r);
  const 근거파일 = path.join(x.폴더, 'shift&v2.json');
  const e = 돌려(['전이내보내기', '--결과', 결과파일, '--기회', 'op_0123456789ab', '--본질잣대', JSON.stringify(잣대()), '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }]), '--키', x.키경로, '--매니페스트', 매니페스트보관(x), '--출력', 근거파일]);
  assert.equal(e.status, 0, e.stderr);
  assert.ok(fs.existsSync(근거파일));
  const 명령줄 = 벤.전이안내명령('op_0123456789ab', path.resolve(근거파일));
  assert.equal(명령줄[명령줄.length - 2], '--근거'); assert.equal(명령줄[명령줄.length - 1], path.resolve(근거파일));
  assert.ok(e.stdout.includes(`--근거 ${벤CLI.셸인용(path.resolve(근거파일))}`), e.stdout);
  assert.ok(e.stdout.includes('"제품 기획"') || e.stdout.includes("'제품 기획'"));
});

test('GA6 동시 --덮어쓰기: 같은 --출력을 서로 다른 --키출력으로 덮어쓰면 출력 폴더 락으로 종료 2, 둘째 키 · 락은 남지 않는다', async (t) => {
  const 폴더 = 임시(t);
  const 출력 = path.join(폴더, 'same-out');
  const k1 = path.join(폴더, 'k1.blind-key.json'); const k2 = path.join(폴더, 'k2.blind-key.json');
  const 신호 = path.join(폴더, 'go.signal');
  const 앞 = 비동기돌려(['초기화', '--축', 'chief', '--출력', 출력, '--키출력', k1, '--덮어쓰기'], { SHIFT_BENCH_TEST_HOOK: `신호파일대기:${신호}` });
  let a;
  try {
    for (let i = 0; i < 400 && !fs.existsSync(`${출력}.write.lock`); i++) await 쉼(25);
    assert.ok(fs.existsSync(`${출력}.write.lock`), 'A가 출력 폴더 락을 쥐었다');
    const q = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--키출력', k2, '--덮어쓰기']);
    fs.writeFileSync(신호, 'go'); // B 결과를 받은 뒤에만 A를 풀어 준다
    assert.equal(q.status, 2, q.stderr); assert.match(q.stderr, /LOCKED/);
    assert.equal(fs.existsSync(k2), false); assert.equal(fs.existsSync(`${k2}.write.lock`), false, 'B가 먼저 잡았을 수 있는 키 락도 해제');
  } finally { try { fs.writeFileSync(신호, 'go'); } catch { /* 이미 씀 */ } a = await 앞; }
  assert.equal(a.code, 0, a.err);
  assert.ok(fs.existsSync(k1));
  assert.doesNotThrow(() => 벤.봉인검증({ 시트: 읽(path.join(출력, 'eval-sheet.json')), 사전등록: 읽(path.join(출력, '사전등록.json')), 키: 읽(k1), manifest: 읽(path.join(출력, 'manifest.json')) }));
  assert.ok(!fs.readdirSync(폴더).some((f) => f.endsWith('.write.lock')));
});

/* ══ 10. GPT 6.2 2차 검수(shift-golden-benchmark-20261208-v2) 회귀 ═══ */

test('GC1 JSON 인자 파일 경로는 앞뒤 공백을 자르지 않는다: \' 잣대.json\'(하나 false)을 주면 잣대.json(모두 true)으로 새지 않고 종료 2', (t) => {
  const { x, r } = 통과결과(t);
  const 폴더 = x.폴더;
  const 결과파일 = 쓰(path.join(폴더, '채점.json'), r);
  쓰(path.join(폴더, ' 잣대.json'), { ...잣대(), '겉포장만 바꾼 것 아님': false });
  쓰(path.join(폴더, '잣대.json'), 잣대());
  const 보관 = 매니페스트보관(x);
  const 인자 = (잣) => ['전이내보내기', '--결과', 결과파일, '--기회', 'op_0123456789ab', '--본질잣대', 잣, '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }]), '--키', x.키경로, '--매니페스트', 보관];

  const 상대 = (잣) => spawnSync(process.execPath, [도구, ...인자(잣)], { encoding: 'utf8', cwd: 폴더, env: 기본env() });
  const p = 상대(' 잣대.json');
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /본질잣대/);
  assert.equal(상대('잣대.json').status, 0);
  assert.equal(상대('  {"단계와 수정 시간 감소": true}  ').status, 2, 'JSON 글은 공백을 걷어 내고 푼다(4키 미충족)');
  assert.throws(() => 벤CLI.json인자(` ${path.join(폴더, '잣대.json')}`, '--본질잣대'), (e) => e.종료 === 2, '앞 공백이 붙은 절대 경로는 다른 파일이다');
});

test('GD1 · GA1 전이내보내기 결과 변조 차단: 결과증명 · 과업결과 재집계 · (--키) 결과서명 HMAC — 해시 그대로 승 1·패 2 → 승 2·패 1은 종료 2', (t) => {
  const x = 준비(t, 'chief', { 기회: 'op_0123456789ab' });
  const 표 = { 'ch-morning-triage': { 결과: '승' }, 'ch-inquiry-draft': { 결과: '패' }, 'ch-research-brief': { 결과: '패' } };
  const 미달 = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 표)), 사전등록: x.사전등록, 키: x.키 });
  assert.equal(미달.통과, false); assert.equal(미달.요약.수정시간비율 <= 0.5, true, '수정 시간은 통과 · 승률만 미달');
  assert.match(미달.결과증명, /^[0-9a-f]{64}$/); assert.match(미달.결과서명, /^[0-9a-f]{64}$/);
  assert.equal(미달.과업결과.length, 3);
  assert.equal(미달.결과증명, 벤.결과증명계산(미달));
  const 기본 = { 기회: 'op_0123456789ab', 본질잣대: 잣대(), 엔터부서: 'LIFE', 바깥근거: [{ url: 'https://bakery.example.com/review' }], 키: x.키, 매니페스트: x.manifest };
  // ① 해시 · 결과증명 그대로 두고 집계만 승 2 · 패 1, 통과 true로 바꿈
  const 변조 = { ...미달, 통과: true, 까닭: [], 실험: { ...미달.실험, 승: 2, 패: 1 } };
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 변조 }), (e) => e.종료 === 2 && /결과증명/.test(e.message));
  // ② 결과증명까지 다시 계산해도 과업결과 재집계(승 1 · 패 2)와 어긋나 거절
  const 증명재계산 = { ...변조, 결과증명: 벤.결과증명계산(변조) };
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 증명재계산 }), (e) => e.종료 === 2 && /다시 집계/.test(e.message));
  // ③ 과업결과 · 실험 · 공개 해시(keyHash · preregHash · assignmentId) · 결과증명까지 모두 일관되게 다시 계산해도
  //    키는 항상 필수(생략 → KEY_MISSING)이고, 키를 주면 결과서명 HMAC이 맞지 않아 KEY_MISMATCH — 어느 쪽이든 종료 2.
  const 과업 = 복제(미달.과업결과); 과업.find((h) => h.과업ID === 'ch-inquiry-draft').결과 = '승';
  const 통째 = { ...변조, 과업결과: 과업, keyHash: 벤.정규해시(x.키), preregHash: x.키.preregHash, assignmentId: x.키.assignmentId }; 통째.결과증명 = 벤.결과증명계산(통째);
  assert.equal(벤.실험집계({ 축: 'chief', 실험ID: 통째.실험.실험ID, 기준대안: 통째.실험.기준대안, 항목: 통째.과업결과 }).통과, true, '재집계까지 일관된 조작');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 통째, 키: null }), 'KEY_MISSING');
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 통째, 키: x.키 }), (e) => e.코드 === 'KEY_MISMATCH' && e.종료 === 2 && /결과서명/.test(e.message));
  // 키를 바꿔 끼우는 우회: keyHash · preregHash · assignmentId가 결과와 하나라도 다르면 KEY_MISMATCH
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...통째, preregHash: hex() }, 키: x.키 }), 'KEY_MISMATCH');
  // 정상 결과는 키 · 원본 manifest와 함께 통과, 다른 실행 키는 거절
  const 정상 = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 기본실험표.chief), 사전등록: x.사전등록, 키: x.키 });
  assert.doesNotThrow(() => 벤.전이내보내기({ ...기본, 결과: 정상, 키: x.키 }));
  const y = 준비(t, 'chief', { 이름: 'other', 시드: 'seed-9', 기회: 'op_0123456789ab' });
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 정상, 키: y.키 }), 'KEY_MISMATCH');
  const 서명없음 = { ...정상 }; delete 서명없음.결과서명;
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 서명없음, 키: x.키 }), 'KEY_MISMATCH');
  // CLI: 변조 JSON 종료 2, 정상 + --키 + --매니페스트 종료 0
  const 보관 = 매니페스트보관(x);
  const 공통 = ['--기회', 'op_0123456789ab', '--본질잣대', JSON.stringify(잣대()), '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }])];
  const 공통닻 = [...공통, '--매니페스트', 보관];
  // GB8: 정상 --키 · --매니페스트를 함께 줘도 KEY_MISSING이 아니라 실제 결과 변조(결과증명 불일치)로 종료 2
  const 변조CLI = 돌려(['전이내보내기', '--결과', 쓰(path.join(x.폴더, '변조.json'), 변조), '--키', x.키경로, ...공통닻]);
  assert.equal(변조CLI.status, 2, 변조CLI.stderr); assert.doesNotMatch(변조CLI.stderr, /KEY_MISSING|MANIFEST_MISSING/); assert.match(변조CLI.stderr, /결과증명/);
  const 통째CLI = 돌려(['전이내보내기', '--결과', 쓰(path.join(x.폴더, '통째.json'), 통째), '--키', x.키경로, ...공통닻]);
  assert.equal(통째CLI.status, 2, 통째CLI.stderr); assert.match(통째CLI.stderr, /KEY_MISMATCH/); assert.match(통째CLI.stderr, /결과서명/);
  const 키생략 = 돌려(['전이내보내기', '--결과', path.join(x.폴더, '통째.json'), ...공통닻]);
  assert.equal(키생략.status, 2, 키생략.stderr); assert.match(키생략.stderr, /KEY_MISSING/);
  const 정상키생략 = 돌려(['전이내보내기', '--결과', 쓰(path.join(x.폴더, '정상0.json'), 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 기본실험표.chief), 사전등록: x.사전등록, 키: x.키 })), ...공통닻]);
  assert.equal(정상키생략.status, 2, '정상 결과도 --키 없이는 내보내지 않는다'); assert.match(정상키생략.stderr, /KEY_MISSING/);
  const ok = 돌려(['전이내보내기', '--결과', 쓰(path.join(x.폴더, '정상.json'), 정상), '--키', x.키경로, ...공통닻]);
  assert.equal(ok.status, 0, ok.stderr);
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /결과증명/); assert.match(규격, /과업결과/); assert.match(규격, /HMAC-SHA256/);
  // GA6 · GA3 · GD6: 키 + 결과 통째 교체 — 다른 실행(y)의 키로 채점 · 서명한 결과는 그 키와 서로 맞지만,
  //      --매니페스트는 필수라 생략하면 MANIFEST_MISSING, 실험 전 보관한 원본 manifest(x)와 대조하면 KEY_MISMATCH(종료 2)
  const 교체 = 벤.실험판정({ 시트: 실험채우기(y.시트, y.키, 기본실험표.chief), 사전등록: y.사전등록, 키: y.키 });
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 교체, 키: y.키, 매니페스트: null }), 'MANIFEST_MISSING');
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 교체, 키: y.키, 매니페스트: x.manifest }), (e) => e.코드 === 'KEY_MISMATCH' && e.종료 === 2 && /--매니페스트/.test(e.message));
  // 같은 시드 재실험: 이전(z)에 통과한 결과 + 그 키는 서로 맞고 assignmentId까지 같지만, 이번 실험(x) 원본 manifest의 keyHash · preregHash와 달라 거절
  const z = 준비(t, 'chief', { 이름: 'same-seed-earlier', 시드: 'seed-1', 기회: 'op_0123456789ab' });
  assert.equal(z.r.assignmentId, x.r.assignmentId, '같은 시드면 assignmentId가 같다(바꿔치기 위험 조건)');
  const 이전통과 = 벤.실험판정({ 시트: 실험채우기(z.시트, z.키, 기본실험표.chief), 사전등록: z.사전등록, 키: z.키 });
  assert.equal(이전통과.통과, true);
  assert.doesNotThrow(() => 벤.전이내보내기({ ...기본, 결과: 이전통과, 키: z.키, 매니페스트: z.manifest }), '이전 실험 자신의 manifest와는 맞는다');
  assert.throws(() => 벤.전이내보내기({ ...기본, 결과: 이전통과, 키: z.키, 매니페스트: x.manifest }), (e) => e.코드 === 'KEY_MISMATCH' && /--매니페스트 (keyHash|preregHash)/.test(e.message));
  assert.doesNotThrow(() => 벤.전이내보내기({ ...기본, 결과: 정상, 키: x.키, 매니페스트: x.manifest }), '원본 manifest와 맞는 정상 결과');
  for (const k of ['keyHash', 'preregHash', 'assignmentId']) 무효코드(() => 벤.전이내보내기({ ...기본, 결과: 정상, 키: x.키, 매니페스트: { ...x.manifest, [k]: hex() } }), 'KEY_MISMATCH');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: 정상, 키: x.키, 매니페스트: { ...x.manifest, 종류: '사전등록' } }), 'KEY_MISMATCH');
  const 교체경로 = 쓰(path.join(x.폴더, '교체.json'), 교체);
  const 교체CLI = 돌려(['전이내보내기', '--결과', 교체경로, '--키', y.키경로, ...공통닻]);
  assert.equal(교체CLI.status, 2, 교체CLI.stderr); assert.match(교체CLI.stderr, /KEY_MISMATCH/);
  const 이전CLI = 돌려(['전이내보내기', '--결과', 쓰(path.join(x.폴더, '이전통과.json'), 이전통과), '--키', z.키경로, ...공통닻]);
  assert.equal(이전CLI.status, 2, 이전CLI.stderr); assert.match(이전CLI.stderr, /KEY_MISMATCH/);
  const 닻없음CLI = 돌려(['전이내보내기', '--결과', 교체경로, '--키', y.키경로, ...공통]);
  assert.equal(닻없음CLI.status, 2, 닻없음CLI.stderr); assert.match(닻없음CLI.stderr, /MANIFEST_MISSING/);
  const 닻ok = 돌려(['전이내보내기', '--결과', path.join(x.폴더, '정상.json'), '--키', x.키경로, ...공통닻]);
  assert.equal(닻ok.status, 0, 닻ok.stderr);
  assert.match(규격, /--매니페스트 <manifest\.json>/); assert.match(규격, /오프라인 신뢰 경계/);
});

test('GD2 물리 분리는 실경로로 비교: 별칭(심볼릭 링크 · 접합점) 아래 --키출력이 평가자 폴더와 같은 디렉터리면 물리 분리 위반', (t) => {
  const 폴더 = 임시(t);
  const 진짜 = path.join(폴더, 'real'); fs.mkdirSync(path.join(진짜, 'out'), { recursive: true });
  const 별칭 = path.join(폴더, 'alias');
  try { fs.symlinkSync(진짜, 별칭, 'junction'); } catch (e) { t.skip(`별칭을 만들 수 없다(${e.code})`); return; }
  assert.equal(벤.실경로정규화(path.join(별칭, 'out', 'none', 'k.blind-key.json')), 벤.실경로정규화(path.join(진짜, 'out', 'none', 'k.blind-key.json')), '없는 꼬리는 실경로 조상에 이어 붙인다');
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(진짜, 'out'), 키출력: path.join(별칭, 'out', 'k.blind-key.json') }), (e) => e.코드 === 'INVALID_BENCHMARK' && /물리 분리/.test(e.message));
  // GC7: 출력이 별칭(접합점) 아래일 때 두 경우를 나눠 코드를 본다.
  //   ① 키가 실경로로는 출력 폴더 「안」(진짜/out/k.json) → 물리 분리 위반(INVALID_BENCHMARK)
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(별칭, 'out'), 키출력: path.join(진짜, 'out', 'k.blind-key.json') }), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /물리 분리/.test(e.message));
  //   ② 키가 출력 폴더의 형제(진짜/k.json)면 물리 분리는 지키지만 출력 경로 구간에 접합점이 있어 SYMLINK_REJECTED
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(별칭, 'out'), 키출력: path.join(진짜, 'k.blind-key.json') }), (e) => e.코드 === 'SYMLINK_REJECTED' && e.종료 === 2);
  assert.equal(fs.existsSync(path.join(진짜, 'k.blind-key.json')), false);
  assert.deepEqual(fs.readdirSync(path.join(진짜, 'out')), []);
  if (process.platform === 'win32') assert.equal(벤.실경로정규화(폴더.toUpperCase()), 벤.실경로정규화(폴더), 'Windows는 대소문자 무시');
});

// GA4: 접합점(junction)과 별개로 Windows 실제 8.3 단축 경로로 물리 분리 거절을 직접 본다.
// Linux syntax-check에서는 조건부 시험(S303)으로 건너뛰고 GitHub Windows에서 실행한다.
// 8.3 생성이 켜진 볼륨이 있으면 새로 만든 긴 폴더의 8.3 이름으로, 꺼진 볼륨(현대 Windows 기본값)에서는
// 실제 존재하는 시스템 8.3 경로(C:\PROGRA~1 ↔ C:\Program Files, 디스크 무쓰기 가상 꼬리)로 실경로 정규화 · 양방향 물리 분리 거절을 검증한다.
test('GD2 물리 분리(Windows 실제 8.3 단축 경로): 8.3 별칭과 긴 실경로 양방향 모두 거부한다', { skip: process.platform !== 'win32' && 'Windows 전용(8.3 단축 이름은 NTFS 기능)' }, (t) => {
  let 긴 = null, 짧은 = null, 실폴더생성 = false;
  for (const 부모 of [os.tmpdir(), process.env.LOCALAPPDATA, process.env.USERPROFILE].filter(Boolean)) {
    let 후보;
    try { 후보 = fs.mkdtempSync(path.join(부모, 'shift-bench-83-')); } catch { continue; }
    t.after(() => fs.rmSync(후보, { recursive: true, force: true }));
    const 대상 = path.join(후보, 'shift-bench-long-folder-name');
    fs.mkdirSync(path.join(대상, 'out'), { recursive: true });
    const r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"for %I in ("${대상}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true });
    const 결과 = (r.stdout || '').trim();
    if (r.error || r.status !== 0) continue;
    const 짧은끝 = path.basename(결과), 긴끝 = path.basename(대상);
    if (결과 && 짧은끝.includes('~') && 짧은끝.toLowerCase() !== 긴끝.toLowerCase() && fs.existsSync(결과)) {
      긴 = 대상; 짧은 = 결과; 실폴더생성 = true; break;
    }
  }
  if (!긴 || !짧은) {
    if (!fs.existsSync('C:\\PROGRA~1') || !fs.existsSync('C:\\Program Files')) {
      t.skip('8.3 단축 이름을 쓸 수 있는 볼륨이나 C:\\PROGRA~1이 없다');
      return;
    }
    긴 = path.join('C:\\Program Files', '__shift_bench_83_virtual__');
    짧은 = path.join('C:\\PROGRA~1', '__shift_bench_83_virtual__');
  }
  t.diagnostic(`실제 8.3 단축 경로: ${짧은} ← ${긴}`);
  assert.match(짧은, /~\d/, '경로에 실제 8.3 단축 성분이 포함된다');
  assert.equal(벤.실경로정규화(path.join(짧은, 'out', 'none', 'k.blind-key.json')), 벤.실경로정규화(path.join(긴, 'out', 'none', 'k.blind-key.json')), '8.3 경로도 긴 실경로로 풀린다');
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(긴, 'out'), 키출력: path.join(짧은, 'out', 'k.blind-key.json') }), (e) => e.코드 === 'INVALID_BENCHMARK' && /물리 분리/.test(e.message));
  // GA3: 역방향 — 출력은 8.3 별칭, 키출력은 긴 경로의 같은 out 폴더 안(형제 경로가 아니다)
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(짧은, 'out'), 키출력: path.join(긴, 'out', 'k.blind-key.json') }), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /물리 분리/.test(e.message));
  if (실폴더생성) assert.deepEqual(fs.readdirSync(path.join(긴, 'out')), []);
  else assert.equal(fs.existsSync(긴), false, '물리 분리 거절 전에 디스크에 아무 폴더도 만들지 않는다');
  // GA12: 출력 폴더 자체의 이름이 8.3 별칭인 경우 — --출력 <긴 이름 폴더> · --키출력 <그 폴더의 8.3 이름>/k.json(과 역방향)도 물리 분리 위반
  let 긴출력 = null, 짧은출력 = null;
  if (실폴더생성) {
    긴출력 = path.join(path.dirname(긴), 'shift-bench-long-output-folder');
    fs.mkdirSync(긴출력);
    const r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"for %I in ("${긴출력}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true });
    const s = (r.stdout || '').trim();
    if (!r.error && r.status === 0 && path.basename(s).includes('~') && path.basename(s).toLowerCase() !== path.basename(긴출력).toLowerCase()) 짧은출력 = s;
  } else { 긴출력 = 'C:\\Program Files'; 짧은출력 = 'C:\\PROGRA~1'; }
  assert.ok(짧은출력, '출력 폴더 자체의 8.3 별칭을 얻는다');
  t.diagnostic(`출력 폴더 자체 8.3: ${짧은출력} ← ${긴출력}`);
  assert.match(path.basename(짧은출력), /~\d/,'출력 폴더의 마지막 성분 자체가 8.3 단축 이름이다');
  for (const [출력, 키출력] of [[긴출력, path.join(짧은출력, '__shift_bench_k.blind-key.json')], [짧은출력, path.join(긴출력, '__shift_bench_k.blind-key.json')], [짧은출력, path.join(긴출력, 'sub', '__shift_bench_k.blind-key.json')]]) {
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력, 키출력 }), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /물리 분리/.test(e.message), `${출력} ↔ ${키출력}`);
  }
  if (실폴더생성) assert.deepEqual(fs.readdirSync(긴출력), [], '거절 전에 출력 폴더에 아무것도 만들지 않는다');
  else assert.equal(fs.existsSync(path.join(긴출력, '__shift_bench_k.blind-key.json')), false);
});

test('GD3 · GA2 조건순열: 시드는 추상 라틴 기호만 정하고 기호 ↔ 조건 대응은 봉인 시점 crypto 셔플(blind-key에만) — 같은 시드라도 슬롯 조건을 역산할 수 없다', (t) => {
  const 배 = 벤.배정만들기({ 축: 'motif0', 시드: 'm0-2026-12' });
  const 배2 = 벤.배정만들기({ 축: 'motif0', 시드: 'm0-2026-12' });
  assert.deepEqual(배.배정, 배2.배정, '같은 시드 = 같은 배정(재현성)');
  assert.ok(!JSON.stringify(배.배정).includes('수정조건') && !벤.조건목록.some((c) => JSON.stringify(배.배정).includes(c)), '배정에는 실제 조건이 없다');
  assert.ok(배.배정.참가자.every((p) => p.슬롯.every((x) => Number.isInteger(x.수정기호) && x.수정기호 >= 0 && x.수정기호 < 5)));
  const 봉인들 = Array.from({ length: 12 }, () => 벤.블라인드봉인(배));
  for (const b of 봉인들) assert.deepEqual([...b.키.조건순열].sort(), [...벤.조건목록].sort());
  assert.ok(new Set(봉인들.map((b) => b.키.조건순열.join('|'))).size > 1, '조건순열은 실행마다 다르다');
  const S01 = new Set(봉인들.map((b) => b.키.조건순열[배.배정.참가자[0].슬롯[0].수정기호]));
  assert.ok(S01.size > 1, `P01-S01 수정 조건이 시드로 고정되지 않는다(${[...S01]})`);
  const x = 준비(t, 'motif0', { 시드: 'm0-2026-12' });
  for (const 비밀 of ['조건순열', '수정기호', ...벤.조건목록]) assert.ok(!JSON.stringify(x.시트).includes(비밀) && !JSON.stringify(x.사전등록).includes(비밀), 비밀);
  // 수정대상 라벨은 조건순열로 푼 조건의 초안이다
  const 슬 = x.시트.참가자[0].슬롯[0]; const 봉 = x.키.배정.참가자[0].슬롯[0];
  assert.equal(x.키.대응[슬.슬롯ID].라벨[슬.수정대상], x.키.조건순열[봉.수정기호]);
  // 조건순열을 깨면(키 변조) 거절
  무효코드(() => 벤.봉인검증({ 시트: x.시트, 사전등록: x.사전등록, 키: { ...x.키, 조건순열: ['c1_base', 'c1_base', 'c3_day1', 'c4a_core', 'c4b_motif'] } }), 'KEY_MISMATCH');
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /조건순열/);
});

test('GD4 실제과업여부: 실제 슬롯은 시트에 null(미확인)로 나가고 평가자가 참거짓으로 확인 — 9과업 중 하나를 false로 적으면 실제 4건 < 5건 종료 2', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 9, 과업수: 9 });
  for (const p of x.시트.참가자) for (const 슬 of p.슬롯) assert.equal(슬.실제과업여부, 슬.과업유형 === '실제' ? null : false);
  const 정상 = 모티프시트채우기(x);
  assert.equal(모채점(x, 정상)().통과, true);
  const 넷 = 복제(정상); 넷.참가자[0].슬롯.find((v) => v.과업유형 === '실제').실제과업여부 = false;
  assert.throws(모채점(x, 넷), (e) => e.코드 === 'INVALID_BENCHMARK' && /실제 과업 4건 < 5건/.test(e.message));
  for (const 값 of [null, 'true', 1]) {
    const 미확인 = 복제(정상); 미확인.참가자[1].슬롯.find((v) => v.과업유형 === '실제').실제과업여부 = 값;
    assert.throws(모채점(x, 미확인), (e) => e.코드 === 'INVALID_BENCHMARK' && /실제과업여부/.test(e.message), String(값));
  }
  const 대표참 = 복제(정상); 대표참.참가자[2].슬롯.find((v) => v.과업유형 === '대표').실제과업여부 = true;
  무효코드(모채점(x, 대표참), 'INVALID_BENCHMARK');
});

test('GD5 봉인 shortform · chief 시트는 「선택」만 받는다: 선택 없이 결과: 승 직접 기입 · 결과 칸 동반은 종료 2', (t) => {
  for (const 축 of ['shortform', 'chief']) {
    const x = 준비(t, 축);
    const 채 = 실험채우기(x.시트, x.키, 기본실험표[축]);
    const 직접 = 복제(채); for (const h of 직접.항목) { h.결과 = '승'; h.선택 = null; }
    assert.throws(() => 벤.실험판정({ 시트: 직접, 사전등록: x.사전등록, 키: x.키 }), (e) => e.코드 === 'INVALID_BENCHMARK' && /결과/.test(e.message));
    const 빠짐 = 복제(채); for (const h of 빠짐.항목) { delete h.선택; h.결과 = '승'; }
    무효코드(() => 벤.실험판정({ 시트: 빠짐, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
    const 같이 = 복제(채); const 풀림 = 벤.블라인드풀기({ 시트: 채, 사전등록: x.사전등록, 키: x.키 }); 같이.항목[0].결과 = 풀림.항목[0].결과;
    무효코드(() => 벤.실험판정({ 시트: 같이, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
    const 이상 = 복제(채); 이상.항목[0].선택 = '승'; 무효코드(() => 벤.실험판정({ 시트: 이상, 사전등록: x.사전등록, 키: x.키 }), 'INVALID_BENCHMARK');
  }
});

test('GD7 · GD8 · GA5 모티프0단계판정: 같은 (참가자, 과업)의 같은 무순서 조건 쌍 중복 · 행 내부 5슬롯 블록 안 조건 중복(1번 ↔ 7번 맞바꿈)은 종료 2', () => {
  // GD7: 59/100 승 입력에서 이긴 항목 3개를 같은 과업에 복제하면 62/103이 되던 부풀리기 차단(짝 순서를 뒤집어도 같은 쌍)
  const 복 = 모티프입력(); const q = 복.참가자[0].과업[0].쌍대.find((v) => v.짝[0] === 'c4b_motif' && v.짝[1] === 'c2_self3');
  복.참가자[0].과업[0].쌍대.push({ 짝: [q.짝[1], q.짝[0]], 승: q.승 });
  assert.throws(() => 벤.모티프0단계판정(복), (e) => e.코드 === 'INVALID_BENCHMARK' && /중복/.test(e.message));
  const 다른과업 = 모티프입력();
  assert.ok(다른과업.참가자[0].과업.every((v) => v.쌍대.some((x) => x.짝[0] === 'c4b_motif' && x.짝[1] === 'c2_self3')), '슬롯마다 같은 쌍이 하나씩 있다');
  assert.equal(벤.모티프0단계판정(다른과업).통과, true, '다른 과업의 같은 쌍은 중복이 아니다');
  // GD8: 첫 5명(또는 전원)의 1번 · 7번 슬롯 수정 조건 맞바꿈 — 인당 합계 · 위치별 빈도는 그대로지만 0..4 블록에 같은 조건이 두 번
  for (const 몇명 of [5, 10]) {
    const 바꿈 = 모티프입력({ N: 10, K: 10 });
    for (const p of 바꿈.참가자.slice(0, 몇명)) [p.과업[0].수정조건, p.과업[6].수정조건] = [p.과업[6].수정조건, p.과업[0].수정조건];
    assert.throws(() => 벤.모티프0단계판정(바꿈), (e) => e.코드 === 'INVALID_BENCHMARK' && /라틴 방진/.test(e.message), `${몇명}명`);
  }
  // 잔여 블록(K = 8 → 5..7)도 주기 5로 본다
  const 잔여 = 모티프입력({ N: 10, K: 8 }); 잔여.참가자[0].과업[7].수정조건 = 잔여.참가자[0].과업[5].수정조건;
  assert.throws(() => 벤.모티프0단계판정(잔여), (e) => e.코드 === 'INVALID_BENCHMARK' && /라틴 방진/.test(e.message));
  for (const K of [8, 9, 10]) assert.equal(벤.모티프0단계판정(모티프입력({ N: 10, K })).통과, true);
  for (const N of [9, 11, 12]) assert.equal(벤.모티프0단계판정(모티프입력({ N, K: 10 })).통과, true, `${N}명 균형 이동`);
  // GA7: 10명 × 10과업 전원의 첫 블록 1번 ↔ 2번 맞바꿈 — 블록 안 중복 · 인당 합계 · 위치별 빈도는 모두 그대로지만 1번 ≠ 6번(주기 5 위반 · 순환 이동 아님)
  const 첫블록 = 모티프입력({ N: 10, K: 10 });
  for (const p of 첫블록.참가자) [p.과업[0].수정조건, p.과업[1].수정조건] = [p.과업[1].수정조건, p.과업[0].수정조건];
  for (const p of 첫블록.참가자) assert.equal(new Set(p.과업.slice(0, 5).map((v) => v.수정조건)).size, 5, '블록 안 중복은 없다');
  assert.throws(() => 벤.모티프0단계판정(첫블록), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /라틴 방진/.test(e.message));
  // 전원의 첫 블록과 둘째 블록을 같이 맞바꿔 주기 5 · 위치별 빈도 · 인당 합계를 모두 지켜도, 참가자 0의 바뀐 행이 기준 행이 되면
  // 다른 참가자의 (1번 ↔ 2번 맞바꾼) 행은 그 기준 행의 순환 이동이 아니라 거절
  const 두블록 = 모티프입력({ N: 10, K: 10 });
  for (const p of 두블록.참가자) for (const b of [0, 5]) [p.과업[b].수정조건, p.과업[b + 1].수정조건] = [p.과업[b + 1].수정조건, p.과업[b].수정조건];
  assert.throws(() => 벤.모티프0단계판정(두블록), (e) => /순환 이동이 아니다/.test(e.message));
  // GA7: 10명 × 10과업에서 참가자 1과 참가자 2의 수정조건 행 전체를 맞바꿈 — 순환 이동 분포 · 주기 5 · 위치별 빈도는 그대로지만
  //      s_1 = 2 ≠ 1 mod 5(규격 「참가자 i의 행 = i mod 5」) 이라 거절
  const 행바꿈 = 모티프입력({ N: 10, K: 10 });
  const [갑, 을] = [행바꿈.참가자[1], 행바꿈.참가자[2]];
  const 갑행 = 갑.과업.map((v) => v.수정조건); 갑.과업.forEach((v, j) => { v.수정조건 = 을.과업[j].수정조건; }); 을.과업.forEach((v, j) => { v.수정조건 = 갑행[j]; });
  assert.throws(() => 벤.모티프0단계판정(행바꿈), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /행 순번 위반/.test(e.message) && /s_p = 2/.test(e.message));
  // 순환 이동 분포 불균형: 정상 순환 행이지만 10명 중 6명이 같은 이동(6 vs 1)이면 거절
  const 쏠림 = 모티프입력({ N: 10, K: 10 });
  쏠림.참가자.forEach((p, i) => { if (i < 6) p.과업.forEach((v, j) => { v.수정조건 = 쏠림.참가자[0].과업[j].수정조건; }); });
  assert.throws(() => 벤.모티프0단계판정(쏠림), (e) => e.코드 === 'INVALID_BENCHMARK' && /행 순환/.test(e.message));
  const 규격글 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격글, /기준 순환 행/); assert.match(규격글, /주기 5/); assert.match(규격글, /순환 이동/);
});

test('GD9 코어 초기화 · 묶음쓰기 · 안전읽기JSON 직접 호출도 경로 PII · 비밀값을 막는다(폴더를 만들지 않는다)', (t) => {
  const 폴더 = 임시(t);
  const 메일폴더 = path.join(폴더, 'rater@example.com');
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: path.join(메일폴더, 'out') }), (e) => e.코드 === 'PII_DETECTED' && !e.message.includes('rater@example.com'));
  assert.equal(fs.existsSync(메일폴더), false);
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(폴더, 'ok'), 키출력: path.join(폴더, 'key-010-1234-5678.json') }), 'PII_DETECTED');
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(폴더, `ghp_${'A1b2C3d4E5'.repeat(4)}`) }), 'SECRET_DETECTED');
  assert.equal(fs.existsSync(path.join(폴더, 'ok')), false);
  무효코드(() => 벤.묶음쓰기([{ 경로: path.join(메일폴더, 'x.json'), 값: 1, 이름: 'x' }]), 'PII_DETECTED');
  무효코드(() => 벤.안전읽기JSON(path.join(메일폴더, 'x.json')), 'PII_DETECTED');
  assert.deepEqual(fs.readdirSync(폴더), []);
});

test('GC3 · GC4 CLI: 내장 "사전등록": false · null은 인접 사전등록.json으로 넘어가지 않고 종료 2, 값 깃발 뒤 등록 깃발은 값 누락 USAGE', (t) => {
  const x = 준비(t, 'chief');
  const 채움 = 실험채우기(x.시트, x.키, 기본실험표.chief);
  for (const 값 of [false, null, 0, []]) {
    const p = 돌려(['채점', '--종류', '실험', '--입력', 쓰(path.join(x.출력, '내장.json'), { ...채움, 사전등록: 값 }), '--키', x.키경로]);
    assert.equal(p.status, 2, `${JSON.stringify(값)} ${p.stderr}`); assert.match(p.stderr, /PREREG_MISMATCH/);
  }
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 쓰(path.join(x.출력, '내장.json'), 채움), '--키', x.키경로]).status, 0, '칸이 없으면 인접 사전등록.json');
  const 출력 = path.join(x.폴더, 'seedless');
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 출력, '--시드', '--json']);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /USAGE/); assert.match(p.stderr, /--시드에 값이 없다/);
  assert.equal(fs.existsSync(출력), false);
  assert.throws(() => 벤CLI.깃발풀기(['--입력', '--출력', 'x'], ['--입력', '--출력'], []), (e) => e.코드 === 'USAGE');
  assert.deepEqual(벤CLI.깃발풀기(['--시드', 'a-1', '--json'], ['--시드'], ['--json']), { _: [], 시드: 'a-1', json: true });
});

test('GD11 락풀기: ENOENT는 넘기고 EACCES 등 삭제 실패는 삼키지 않고 WRITE_FAILED(종료 2)', (t) => {
  const 폴더 = 임시(t);
  const 잡음 = 벤.락잡기([path.join(폴더, 'a')]);
  const 원래 = fs.unlinkSync;
  fs.unlinkSync = () => { const e = new Error('주입'); e.code = 'EACCES'; throw e; };
  try { 무효코드(() => 벤.락풀기(잡음), 'WRITE_FAILED'); } finally { fs.unlinkSync = 원래; }
  벤.락풀기(잡음);
  assert.doesNotThrow(() => 벤.락풀기(잡음), '이미 없으면(ENOENT) 조용히 넘긴다');
  assert.deepEqual(fs.readdirSync(폴더), []);
});

/* ══ 11. 끝 판 전체 검수(shift-golden-benchmark-20261208-final) 회귀 ═══ */

test('GF-D1 전화식: 하이픈 없는 유선 · 070, 한쪽만 구분, 지역번호 괄호 + 공백을 모두 잡고 날짜 · 8자리 숫자 · 64자 hex는 오탐하지 않는다', () => {
  for (const 번호 of ['0212345678', '0311234567', '07012345678', '02-12345678', '02)12345678', '(02) 1234-5678', '(031)123-4567', '070 1234 5678', '02-1234-5678']) {
    무효코드(() => 벤.개인정보검사({ 메모: `연락 ${번호} 주세요` }), 'PII_DETECTED');
    assert.ok(!벤.가림(`연락 ${번호}`).includes(번호.replace(/\D/g, '').slice(-4)), `${번호}가 가려져야 한다`);
  }
  const 정상해시 = `0212345678${'a'.repeat(54)}`;
  for (const 글 of ['2026-12-08', '20261208', '12345678', '측정일 2026-12-08 · 02:30', '버전 0.2.1234', 정상해시, 'a'.repeat(54) + '0212345678']) {
    assert.equal(벤.가림(글), 글, `${글}은 전화번호가 아니다`);
  }
  assert.doesNotThrow(() => 벤.개인정보검사({ 메모: '2026-12-08 측정 · 20261208 · 12345678', assignmentId: 정상해시 }));
});

test('GF-D2 봉인검증 불변식: 사전등록 기준대안 = 축 고정값, 키.배정 = 시드 · 사전등록 재계산 배정, 키.대응 구조 유효(깨지면 TypeError 대신 KEY_MISMATCH)', (t) => {
  const 폴더 = 임시(t);
  const x = 준비(t, 'chief', { 폴더, 이름: 'c' });
  const m = 준비(t, 'motif0', { 폴더, 이름: 'm', 참가자수: 9, 과업수: 8 });
  const aid = (축, 사전등록, 시드, 배정) => {
    const 본 = 복제(사전등록); delete 본.sha256; delete 본.등록ID;
    return 벤.정규해시({ 판: 벤.판, 축, 계획지문: 벤.정규해시(본), 시드, 배정 });
  };
  /** 키 · 사전등록을 고친 뒤 해시 사슬(sha256 · preregHash · assignmentId · keyHash)을 모두 다시 맞춘다(봉인 자체는 그럴듯하게). */
  const 재봉인 = (b, { 사전등록고침 = null, 키고침 = null } = {}) => {
    let 사 = 복제(b.사전등록);
    if (사전등록고침) { 사전등록고침(사); const { sha256: _, ...본 } = 사; 사 = { ...본, sha256: 벤.정규해시(본) }; }
    const 키 = 복제(b.키); 키.preregHash = 벤.정규해시(사);
    if (키고침) 키고침(키);
    키.assignmentId = aid(키.축, 사, 키.시드, 키.배정);
    const 시트 = { ...복제(b.시트), assignmentId: 키.assignmentId, keyHash: 벤.정규해시(키) };
    return { 시트, 사전등록: 사, 키 };
  };
  assert.doesNotThrow(() => 벤.봉인검증(재봉인(x)), '아무것도 안 고친 재봉인은 통과');
  assert.doesNotThrow(() => 벤.봉인검증(재봉인(m)));
  // ① 사전등록 기준대안 바꿔치기(해시 사슬은 맞춤)
  assert.throws(() => 벤.봉인검증(재봉인(x, { 사전등록고침: (s) => { s.기준대안 = 'Free 도구 · 2026-12-08'; } })), (e) => e.코드 === 'PREREG_MISMATCH' && e.종료 === 2 && /기준대안/.test(e.message));
  // ② 배정 변조(assignmentId까지 다시 계산): 항목 과업 순서 맞바꿈 · motif0 슬롯 수정기호 · 행 바꿈 · 배정 깨짐
  const 배정오류 = (b, f) => assert.throws(() => 벤.봉인검증(재봉인(b, { 키고침: f })), (e) => e.코드 === 'KEY_MISMATCH' && e.종료 === 2 && /배정/.test(e.message));
  배정오류(x, (k) => { const [h0, h1] = k.배정.항목; [h0.과업ID, h1.과업ID] = [h1.과업ID, h0.과업ID]; });
  배정오류(m, (k) => { const s = k.배정.참가자[0].슬롯; [s[0].수정기호, s[1].수정기호] = [s[1].수정기호, s[0].수정기호]; });
  배정오류(m, (k) => { k.배정.참가자[1].행 = 0; });
  배정오류(m, (k) => { k.배정.참가자 = 'x'; });
  배정오류(x, (k) => { k.배정 = { 항목: null }; });
  // ③ 대응 구조 깨짐(keyHash는 맞춤) → TypeError 없이 KEY_MISMATCH
  const 대응오류 = (b, f) => {
    const 입 = 재봉인(b, { 키고침: f });
    무효코드(() => 벤.봉인검증(입), 'KEY_MISMATCH');
    if (b.키.축 === 'motif0') 무효코드(() => 벤.모티프0채점({ ...입, 시트: { ...모티프시트채우기({ ...b, 키: b.키 }), assignmentId: 입.시트.assignmentId, keyHash: 입.시트.keyHash } }), 'KEY_MISMATCH');
  };
  대응오류(x, (k) => { k.대응 = []; });
  대응오류(x, (k) => { k.대응.E01 = 'x'; });
  대응오류(x, (k) => { k.대응.E01 = { 안A: '실험', 안B: '실험' }; });
  대응오류(x, (k) => { delete k.대응.E02; });
  const 첫슬롯 = m.키.배정.참가자[0].슬롯[0].슬롯ID;
  대응오류(m, (k) => { k.대응[첫슬롯] = null; });
  대응오류(m, (k) => { const d = k.대응[첫슬롯]; d.비교[Object.keys(d.비교)[0]] = null; });
  대응오류(m, (k) => { const d = k.대응[첫슬롯]; delete d.비교순서; });
  대응오류(m, (k) => { const d = k.대응[첫슬롯]; d.라벨[Object.keys(d.라벨)[0]] = 'c1_base'; d.라벨[Object.keys(d.라벨)[1]] = 'c1_base'; });
  대응오류(m, (k) => { const d = k.대응[첫슬롯]; d.반바넘 = { a: '당사자A', b: '당사자A' }; });
  대응오류(m, (k) => { k.대응.extra = 복제(k.대응[첫슬롯]); });
});

test('GF-E1 전이내보내기 전체 입력 PII: 결과 · 키 · 매니페스트 · 본질잣대 · 원본 바깥근거 객체 전체를 검사하고, 래퍼 { 바깥손님근거 }의 미허용 형제 칸은 종료 2', (t) => {
  const { x, r } = 통과결과(t);
  const 목록 = [{ url: 'https://bakery.example.com/review' }];
  const 기본 = { 결과: r, 기회: 'op_0123456789ab', 본질잣대: 잣대(), 엔터부서: 'contents', 바깥근거: { 바깥손님근거: 목록 }, 키: x.키, 매니페스트: x.manifest };
  assert.deepEqual(Object.keys(벤.전이내보내기(기본)), ['기회', '실험', '본질잣대', '엔터첫손님부서', '바깥손님근거'], '래퍼 객체 정상 통과');
  assert.throws(() => 벤.전이내보내기({ ...기본, 바깥근거: { 바깥손님근거: 목록, 담당자: '김담당' } }), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /허용하지 않은 칸/.test(e.message));
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: { 바깥손님근거: 목록, 메모: '연락 owner@example.com' } }), 'PII_DETECTED');
  무효코드(() => 벤.전이내보내기({ ...기본, 바깥근거: { 바깥손님근거: 목록, 담당자: '010-1234-5678' } }), 'PII_DETECTED');
  무효코드(() => 벤.전이내보내기({ ...기본, 본질잣대: { ...잣대(), 'owner@example.com': true } }), 'PII_DETECTED');
  무효코드(() => 벤.전이내보내기({ ...기본, 키: { ...x.키, 메모: '0212345678' } }), 'PII_DETECTED');
  무효코드(() => 벤.전이내보내기({ ...기본, 매니페스트: { ...x.manifest, 메모: 'owner@example.com' } }), 'PII_DETECTED');
  무효코드(() => 벤.전이내보내기({ ...기본, 결과: { ...r, 메모: '(02) 1234-5678' } }), 'PII_DETECTED');
});

test('GF-D3 안전읽기JSON: UTF-8 BOM이 붙은 정상 JSON 파일을 읽는다', (t) => {
  const 폴더 = 임시(t);
  const p = path.join(폴더, 'bom.json');
  fs.writeFileSync(p, `﻿${JSON.stringify({ 가: 1, 나: ['다'] })}`, 'utf8');
  assert.equal(fs.readFileSync(p)[0], 0xef, 'BOM 바이트가 실제로 붙어 있다');
  assert.deepEqual(벤.안전읽기JSON(p, 'bom'), { 가: 1, 나: ['다'] });
  fs.writeFileSync(p, '﻿{ 깨진', 'utf8');
  무효코드(() => 벤.안전읽기JSON(p, 'bom'), 'INVALID_BENCHMARK');
});

test('GF-D4 경로검사: res-<64hex>.json · 40자 hex 폴더명은 허용, 32자 이상 혼합 토큰 · 대문자 hex · 확정 PII · 비밀 접두어는 차단', (t) => {
  const 폴더 = 임시(t);
  const h64 = 벤.sha256('fixed'); const h40 = h64.slice(0, 40);
  for (const p of [path.join(폴더, `res-${h64}.json`), path.join(폴더, h40, 'eval-sheet.json'), path.join(폴더, h64, `${h40}.json`)]) assert.doesNotThrow(() => 벤.경로검사(p, '--결과'), p);
  const 결과파일 = path.join(폴더, `res-${h64}.json`); 쓰(결과파일, { 가: 1 });
  assert.deepEqual(벤.안전읽기JSON(결과파일, '--결과'), { 가: 1 });
  무효코드(() => 벤.경로검사(path.join(폴더, `k-${'a1'.repeat(17)}.json`), '--키'), 'SECRET_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, `k-${h64.toUpperCase()}.json`), '--키'), 'SECRET_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, `${h64}x`, 'a.json'), '--키'), 'SECRET_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, `sk-${'A'.repeat(20)}`, 'a.json'), '--키'), 'SECRET_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, 'token=abc', 'a.json'), '--키'), 'SECRET_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, 'owner@example.com', 'a.json'), '--키'), 'PII_DETECTED');
  무효코드(() => 벤.경로검사(path.join(폴더, '0212345678.json'), '--키'), 'PII_DETECTED');
  const p = 돌려(['채점', '--종류', '재현', '--입력', path.join(폴더, `res-${h64}.json`)]);
  assert.ok(!/SECRET_DETECTED|PII_DETECTED/.test(p.stderr), p.stderr);
});

test('GF-D5 motif0 참가자 순서를 바꿔 취합한 정상 시트([P02, P01, P03, ...])도 봉인 배정 순서로 풀려 통과한다', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 9, 과업수: 10 });
  const 정상 = 모티프시트채우기(x);
  const r1 = 모채점(x, 정상)();
  assert.equal(r1.통과, true, r1.까닭.join(' / '));
  const 뒤섞음 = 복제(정상); [뒤섞음.참가자[0], 뒤섞음.참가자[1]] = [뒤섞음.참가자[1], 뒤섞음.참가자[0]];
  assert.deepEqual(뒤섞음.참가자.slice(0, 3).map((p) => p.참가자ID), ['P02', 'P01', 'P03']);
  const r2 = 모채점(x, 뒤섞음)();
  assert.equal(r2.통과, true, r2.까닭.join(' / '));
  assert.deepEqual(r2.지표, r1.지표);
  const 역순 = 복제(정상); 역순.참가자.reverse();
  assert.equal(모채점(x, 역순)().통과, true);
  assert.deepEqual(벤.블라인드풀기({ 시트: 역순, 사전등록: x.사전등록, 키: x.키 }).참가자.map((p) => p.참가자ID), x.키.배정.참가자.map((p) => p.참가자ID));
});

test('GF-E2 교차평가 판정자가 배열이 아니면(문체 지정 제외 과업 포함) 관문 미달 종료 3이 아니라 INVALID_BENCHMARK 종료 2', () => {
  for (const 값 of ['J01', { id: 'J01' }, null, 3]) {
    const a = 모티프입력(); a.참가자[0].과업.find((v) => v.교차평가).교차평가['1길_내장창'].판정자 = 값;
    assert.throws(() => 벤.모티프0단계판정(a), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /판정자는 배열/.test(e.message), JSON.stringify(값));
    const b = 모티프입력(); const 교 = b.참가자[1].과업.find((v) => v.교차평가); 교.문체명시지정 = true; 교.교차평가['2길_외부패킷'].판정자 = 값;
    무효코드(() => 벤.모티프0단계판정(b), 'INVALID_BENCHMARK');
  }
  const 빈 = 모티프입력(); 빈.참가자[0].과업.find((v) => v.교차평가).교차평가['1길_내장창'].판정자 = [];
  assert.equal(벤.모티프0단계판정(빈).통과, false, '빈 배열은 스키마상 유효 · 경로 누락 관문 미달');
});

test('GF-C1 채점 입력: manifest.json · 인접 사전등록.json · 기본 <폴더>.blind-key.json이 깨진 심볼릭 링크(dangling)면 조용히 건너뛰지 않고 종료 2', (t) => {
  const 폴더 = 임시(t);
  const 링크 = (대상, 경로) => { try { fs.symlinkSync(대상, 경로); return true; } catch { return false; } };
  if (!링크(path.join(폴더, '없음-시험.json'), path.join(폴더, '시험링크'))) { t.skip('심볼릭 링크를 만들 수 없는 환경'); return; }
  const x = 준비(t, 'chief', { 폴더, 이름: 'a' });
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력]).status, 0);
  // ① manifest.json dangling
  fs.renameSync(path.join(x.출력, 'manifest.json'), path.join(폴더, 'manifest-치움.json'));
  링크(path.join(폴더, '없는-manifest.json'), path.join(x.출력, 'manifest.json'));
  let p = 돌려(['채점', '--종류', '실험', '--입력', x.출력]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /SYMLINK_REJECTED/);
  fs.unlinkSync(path.join(x.출력, 'manifest.json'));
  // ② 기본 <폴더>.blind-key.json dangling(키 누락 KEY_MISSING이 아니라 심볼릭 링크 거절)
  fs.renameSync(x.키경로, path.join(폴더, '치운키.json'));
  링크(path.join(폴더, '없는키.json'), x.키경로);
  p = 돌려(['채점', '--종류', '실험', '--입력', x.출력]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /SYMLINK_REJECTED/);
  // ③ 파일 입력의 인접 사전등록.json dangling
  const 따로 = path.join(폴더, 'loose'); fs.mkdirSync(따로);
  const 입력 = 쓰(path.join(따로, 'sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  링크(path.join(폴더, '없는-사전등록.json'), path.join(따로, '사전등록.json'));
  p = 돌려(['채점', '--종류', '실험', '--입력', 입력, '--키', path.join(폴더, '치운키.json')]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /SYMLINK_REJECTED/);
});

test('GF-C2 빈 문자열 깃발값(--키 "" · --매니페스트 "" · --출력 "" · --키출력 "")은 미지정으로 무시되지 않고 USAGE 종료 2', (t) => {
  const x = 준비(t, 'chief');
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  for (const args of [
    ['채점', '--종류', '실험', '--입력', x.출력, '--키', ''],
    ['채점', '--종류', '실험', '--입력', x.출력, '--출력', ''],
    ['초기화', '--축', 'chief', '--출력', path.join(x.폴더, 'new'), '--키출력', ''],
    ['전이내보내기', '--결과', 'r.json', '--기회', 'op_0123456789ab', '--본질잣대', '{}', '--엔터부서', 'CONTENTS', '--바깥근거', '[]', '--키', 'k.blind-key.json', '--매니페스트', ''],
  ]) {
    const p = 돌려(args);
    assert.equal(p.status, 2, `${args.join(' ')} → ${p.stderr}`); assert.match(p.stderr, /USAGE/); assert.match(p.stderr, /빈 값/);
  }
  assert.equal(fs.existsSync(path.join(x.폴더, 'new')), false);
  assert.throws(() => 벤CLI.깃발풀기(['--키', ''], ['--키'], []), (e) => e.코드 === 'USAGE');
});

/* ══ 11. GPT Sol 지적 32건(golden-task-benchmark-a) 회귀 ═══ */

const 기회A = 'op_0123456789ab';
const 기회B = 'op_ba9876543210';
const 전이기본 = (x, r, 덧 = {}) => ({ 결과: r, 기회: 기회A, 본질잣대: 잣대(), 엔터부서: 'LIFE', 바깥근거: [{ url: 'https://bakery.example.com/review' }], 키: x.키, 매니페스트: x.manifest, ...덧 });

test('GA2 · GD7 기회 바인딩: 초기화 --기회가 사전등록 · manifest · 시트 · 결과(결과증명 · 결과서명)에 실리고, 기회 A의 결과 · 키 · 매니페스트로 기회 B 전이 근거를 낼 수 없다', (t) => {
  const 폴더 = 임시(t);
  // CLI 초기화 --기회: 형식 검사 · motif0 거절
  for (const 나쁜 of ['op_xyz', 'op_0123456789AB', 'op_0123456789abc', '0123456789ab']) {
    const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, `bad-${나쁜}`), '--기회', 나쁜]);
    assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /USAGE/); assert.equal(fs.existsSync(path.join(폴더, `bad-${나쁜}`)), false);
  }
  const m0 = 돌려(['초기화', '--축', 'motif0', '--출력', path.join(폴더, 'm0'), '--기회', 기회A]);
  assert.equal(m0.status, 2, m0.stderr); assert.match(m0.stderr, /USAGE/);
  const ok = 돌려(['초기화', '--축', 'shortform', '--출력', path.join(폴더, 'sf'), '--기회', 기회A, '--json']);
  assert.equal(ok.status, 0, ok.stderr); assert.equal(JSON.parse(ok.stdout).기회, 기회A);
  const 출력 = path.join(폴더, 'sf');
  assert.equal(읽(path.join(출력, '사전등록.json')).기회, 기회A);
  assert.equal(읽(path.join(출력, 'manifest.json')).기회, 기회A);
  assert.equal(읽(path.join(출력, 'eval-sheet.json')).기회, 기회A);
  // 결과에 기회가 실리고 결과증명 · 결과서명이 기회를 덮는다
  const { x, r } = 통과결과(t, 기회A);
  assert.equal(r.기회, 기회A);
  assert.notEqual(벤.결과증명계산({ ...r, 기회: 기회B }), r.결과증명, '기회를 바꾸면 결과증명이 달라진다');
  assert.doesNotThrow(() => 벤.전이내보내기(전이기본(x, r)));
  // 기회 A 결과 · 키 · 매니페스트를 그대로 두고 --기회 B로 내보내기 → KEY_MISMATCH
  assert.throws(() => 벤.전이내보내기(전이기본(x, r, { 기회: 기회B })), (e) => e.코드 === 'KEY_MISMATCH' && /바인딩된 기회와 다르다/.test(e.message));
  // 결과의 기회만 B로 고치면 결과증명이 깨지고, 결과증명까지 다시 계산하면 결과서명(HMAC)이 깨진다
  assert.throws(() => 벤.전이내보내기(전이기본(x, { ...r, 기회: 기회B }, { 기회: 기회B })), (e) => e.종료 === 2 && /결과증명/.test(e.message));
  const 재증명 = { ...r, 기회: 기회B }; 재증명.결과증명 = 벤.결과증명계산(재증명);
  assert.throws(() => 벤.전이내보내기(전이기본(x, 재증명, { 기회: 기회B, 매니페스트: { ...x.manifest, 기회: 기회B } })), (e) => e.코드 === 'KEY_MISMATCH' && /결과서명/.test(e.message));
  // 매니페스트 기회만 다르면 거절
  무효코드(() => 벤.전이내보내기(전이기본(x, r, { 매니페스트: { ...x.manifest, 기회: 기회B } })), 'KEY_MISMATCH');
  // 기회 없이 초기화한 실험 결과는 전이 근거로 내보내지 않는다
  const 무기회 = 준비(t, 'shortform', { 이름: 'no-op' });
  const 무결과 = 벤.실험판정({ 시트: 실험채우기(무기회.시트, 무기회.키, 기본실험표.shortform), 사전등록: 무기회.사전등록, 키: 무기회.키 });
  assert.equal(무결과.기회, null);
  assert.throws(() => 벤.전이내보내기(전이기본(무기회, 무결과)), (e) => e.코드 === 'KEY_MISMATCH' && /바인딩된 기회가 없다/.test(e.message));
  // 봉인검증: 시트 · manifest의 기회 칸 변조는 거절
  const 채움 = 실험채우기(x.시트, x.키, 기본실험표.shortform);
  무효코드(() => 벤.실험판정({ 시트: { ...채움, 기회: 기회B }, 사전등록: x.사전등록, 키: x.키 }), 'PREREG_MISMATCH');
  const 기회뺌 = { ...채움 }; delete 기회뺌.기회;
  무효코드(() => 벤.실험판정({ 시트: 기회뺌, 사전등록: x.사전등록, 키: x.키 }), 'PREREG_MISMATCH');
  무효코드(() => 벤.실험판정({ 시트: 채움, 사전등록: x.사전등록, 키: x.키, manifest: { ...x.manifest, 기회: 기회B } }), 'KEY_MISMATCH');
  // CLI 끝까지: 기회 A 실험을 --기회 B로 내보내면 종료 2
  const 결과파일 = 쓰(path.join(x.폴더, 'r.json'), r); const 보관 = 매니페스트보관(x);
  const 인자 = (기회) => ['전이내보내기', '--결과', 결과파일, '--기회', 기회, '--본질잣대', JSON.stringify(잣대()), '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }]), '--키', x.키경로, '--매니페스트', 보관];
  assert.equal(돌려(인자(기회A)).status, 0);
  const 다른 = 돌려(인자(기회B));
  assert.equal(다른.status, 2, 다른.stderr); assert.match(다른.stderr, /KEY_MISMATCH/);
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /초기화 --축 shortform --출력 "\$W\/sf" --기회 op_0123456789ab/);
});

test('GC2 · GC3 매니페스트: --매니페스트 · 폴더 manifest.json 내용이 null · 비객체면 생략이 아니라 종료 2, 파일 직접 채점도 인접 manifest.json을 대조한다', (t) => {
  const { x, r } = 통과결과(t);
  const 결과파일 = 쓰(path.join(x.폴더, 'r.json'), r);
  const 인자 = (닻) => ['전이내보내기', '--결과', 결과파일, '--기회', 기회A, '--본질잣대', JSON.stringify(잣대()), '--엔터부서', 'LIFE', '--바깥근거', JSON.stringify([{ url: 'https://bakery.example.com/review' }]), '--키', x.키경로, '--매니페스트', 닻];
  for (const [이름, 글] of [['null', 'null'], ['arr', '[]'], ['str', '"manifest"'], ['num', '0']]) {
    const 닻 = path.join(x.폴더, `닻-${이름}.json`); fs.writeFileSync(닻, 글);
    const p = 돌려(인자(닻));
    assert.equal(p.status, 2, `${이름}: ${p.stderr}`); assert.match(p.stderr, /INVALID_BENCHMARK/); assert.match(p.stderr, /객체가 아니다/);
  }
  // 폴더 채점: manifest.json이 있는데 null이면 생략으로 보지 않는다
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.shortform));
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력]).status, 0);
  const 원 = fs.readFileSync(path.join(x.출력, 'manifest.json'));
  for (const 글 of ['null', '[]', 'false']) {
    fs.writeFileSync(path.join(x.출력, 'manifest.json'), 글);
    const p = 돌려(['채점', '--종류', '실험', '--입력', x.출력]);
    assert.equal(p.status, 2, `${글}: ${p.stderr}`); assert.match(p.stderr, /manifest\.json 내용이 객체가 아니다/);
  }
  fs.writeFileSync(path.join(x.출력, 'manifest.json'), 원);
  // GC3: 파일 직접 지정 — 같은 폴더의 manifest.json도 봉인 대조(assignmentId · keyHash · preregHash · 기회)
  const 시트파일 = 쓰(path.join(x.출력, '시트사본.json'), 실험채우기(x.시트, x.키, 기본실험표.shortform));
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]).status, 0);
  for (const k of ['keyHash', 'preregHash', 'assignmentId']) {
    쓰(path.join(x.출력, 'manifest.json'), { ...x.manifest, [k]: hex() });
    const p = 돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]);
    assert.equal(p.status, 2, `${k}: ${p.stderr}`); assert.match(p.stderr, /KEY_MISMATCH/);
  }
  쓰(path.join(x.출력, 'manifest.json'), { ...x.manifest, 기회: 기회B });
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]).status, 2);
  fs.writeFileSync(path.join(x.출력, 'manifest.json'), 'null');
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]).status, 2, '인접 manifest.json null도 거절');
  fs.writeFileSync(path.join(x.출력, 'manifest.json'), 원);
});

test('GC4 인접 사전등록.json이 있으면 값이 false · null · 배열이어도 건너뛰지 않고 PREREG_MISMATCH(종료 2)', (t) => {
  const x = 준비(t, 'chief');
  const 따로 = fs.mkdtempSync(path.join(x.폴더, 'gc4-'));
  const 시트파일 = 쓰(path.join(따로, 'sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  // 인접이 없으면 사전등록 없음 → PREREG_MISMATCH, 정상 인접이면 통과
  assert.match(돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]).stderr, /PREREG_MISMATCH/);
  쓰(path.join(따로, '사전등록.json'), x.사전등록);
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]).status, 0);
  for (const 글 of ['false', 'null', '0', '""', '[]']) {
    fs.writeFileSync(path.join(따로, '사전등록.json'), 글);
    const p = 돌려(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로]);
    assert.equal(p.status, 2, `${글}: ${p.stderr}`); assert.match(p.stderr, /PREREG_MISMATCH/); assert.match(p.stderr, /인접 사전등록\.json 내용이 객체가 아니다/);
    // 내장 사전등록이 정상이어도 인접 파일이 falsy면 대조를 건너뛰지 않는다
    const 내장 = 쓰(path.join(따로, 'embedded.json'), { ...실험채우기(x.시트, x.키, 기본실험표.chief), 사전등록: x.사전등록 });
    const q = 돌려(['채점', '--종류', '실험', '--입력', 내장, '--키', x.키경로]);
    assert.equal(q.status, 2, `${글} 내장: ${q.stderr}`); assert.match(q.stderr, /PREREG_MISMATCH/);
  }
});

test('GC5 --출력이 입력 파일(--입력 · 폴더 안 eval-sheet · 사전등록 · manifest · --키 · --결과 · --매니페스트 · --본질잣대 · --바깥근거)과 같거나 겹치면 쓰기 전에 종료 2', (t) => {
  const { x, r } = 통과결과(t);
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.shortform));
  const 감시 = ['eval-sheet.json', '사전등록.json', 'manifest.json'].map((f) => path.join(x.출력, f)).concat(x.키경로);
  const 전 = 감시.map(파일해시);
  const 겹침 = (args, 이름) => { const p = 돌려(args); assert.equal(p.status, 2, `${이름}: ${p.stderr}`); assert.match(p.stderr, /USAGE/); assert.match(p.stderr, /겹친다/); };
  for (const 대상 of [...감시, x.출력]) 겹침(['채점', '--종류', '실험', '--입력', x.출력, '--출력', 대상, '--덮어쓰기'], `폴더 채점 → ${path.basename(대상)}`);
  // 대소문자 · 상대 경로가 달라도 실경로로 같은 파일이면 겹침
  if (process.platform === 'win32') 겹침(['채점', '--종류', '실험', '--입력', x.출력, '--출력', x.키경로.toUpperCase(), '--덮어쓰기'], '대소문자 다른 키 경로');
  // 파일 채점: --입력 자체 · 인접 사전등록 · 인접 manifest · --키
  const 시트파일 = path.join(x.출력, 'eval-sheet.json');
  for (const 대상 of [시트파일, path.join(x.출력, '사전등록.json'), path.join(x.출력, 'manifest.json'), x.키경로]) 겹침(['채점', '--종류', '실험', '--입력', 시트파일, '--키', x.키경로, '--출력', 대상, '--덮어쓰기'], `파일 채점 → ${path.basename(대상)}`);
  // 재현 채점: --출력 = --입력
  const 재현 = 쓰(path.join(x.폴더, '재현.json'), 재현기본());
  겹침(['채점', '--종류', '재현', '--입력', 재현, '--출력', 재현, '--덮어쓰기'], '재현 --입력');
  assert.deepEqual(감시.map(파일해시), 전, '입력 파일은 그대로다');
  // 전이내보내기: --결과 · --키 · --매니페스트 · --본질잣대 · --바깥근거 파일
  const 결과파일 = 쓰(path.join(x.폴더, 'r.json'), r); const 보관 = 매니페스트보관(x);
  const 잣대파일 = 쓰(path.join(x.폴더, 'e.json'), 잣대()); const 바깥파일 = 쓰(path.join(x.폴더, 'b.json'), [{ url: 'https://bakery.example.com/review' }]);
  const 전이 = (출력) => ['전이내보내기', '--결과', 결과파일, '--기회', 기회A, '--본질잣대', 잣대파일, '--엔터부서', 'LIFE', '--바깥근거', 바깥파일, '--키', x.키경로, '--매니페스트', 보관, '--출력', 출력, '--덮어쓰기'];
  const 전이전 = [결과파일, x.키경로, 보관, 잣대파일, 바깥파일].map(파일해시);
  for (const 대상 of [결과파일, x.키경로, 보관, 잣대파일, 바깥파일]) 겹침(전이(대상), `전이 → ${path.basename(대상)}`);
  assert.deepEqual([결과파일, x.키경로, 보관, 잣대파일, 바깥파일].map(파일해시), 전이전);
  // 겹치지 않는 출력은 정상
  assert.equal(돌려(['채점', '--종류', '실험', '--입력', x.출력, '--출력', path.join(x.출력, '결과.json')]).status, 0, '폴더 안 새 결과 파일은 입력과 겹치지 않는다');
  assert.equal(돌려(전이(path.join(x.폴더, 'transition.json'))).status, 0);
  // GB5: --결과 · --키 · --매니페스트는 언제나 파일 경로다 — 상대 파일 이름이 {} · [] 처럼 JSON 글로 보여도 겹침 검사에서 빠지지 않는다
  const 괄호폴더 = path.join(x.폴더, 'brace'); fs.mkdirSync(괄호폴더);
  for (const [이름, 칸] of [['{}', '--결과'], ['[]', '--키'], ['{m}', '--매니페스트']]) {
    const 대상 = path.join(괄호폴더, 이름);
    fs.copyFileSync(칸 === '--결과' ? 결과파일 : 칸 === '--키' ? x.키경로 : 보관, 대상);
    const 전해시 = 파일해시(대상);
    const 인자 = { '--결과': 결과파일, '--키': x.키경로, '--매니페스트': 보관, [칸]: 이름 };
    const p = spawnSync(process.execPath, [도구, '전이내보내기', '--결과', 인자['--결과'], '--기회', 기회A, '--본질잣대', 잣대파일, '--엔터부서', 'LIFE', '--바깥근거', 바깥파일, '--키', 인자['--키'], '--매니페스트', 인자['--매니페스트'], '--출력', 이름, '--덮어쓰기'], { encoding: 'utf8', cwd: 괄호폴더, env: 기본env() });
    assert.equal(p.status, 2, `${칸} ${이름}: ${p.stderr}`); assert.match(p.stderr, /USAGE/); assert.match(p.stderr, /겹친다/);
    assert.equal(파일해시(대상), 전해시, `${칸} 파일 ${이름}을 덮지 않는다`);
  }
});

test('GC6 --출력 res-<64자 hex>.json: 최종 출력 검사를 쓰기 전에 끝내고 출력 경로 칸은 경로 전용 검사 — 오탐 없이 쓰고, PII가 섞인 결과는 파일을 만들지 않는다', async (t) => {
  const x = 준비(t, 'chief');
  쓰(path.join(x.출력, 'eval-sheet.json'), 실험채우기(x.시트, x.키, 기본실험표.chief));
  for (const json of [true, false]) {
    const 결과 = path.join(x.폴더, `res-${hex()}.json`);
    const p = 돌려(['채점', '--종류', '실험', '--입력', x.출력, '--출력', 결과, ...(json ? ['--json'] : [])]);
    assert.equal(p.status, 0, p.stderr);
    assert.ok(fs.existsSync(결과)); assert.equal(읽(결과).통과, true);
    assert.ok(p.stdout.includes(path.basename(결과)), '출력 경로를 그대로 보인다');
  }
  // 경로에 비밀 꼴 32자 혼합 토큰이 있으면 여전히 거절(경로 전용 검사)
  const 나쁜 = path.join(x.폴더, `res-${'A1'.repeat(20)}.json`);
  const q = 돌려(['채점', '--종류', '실험', '--입력', x.출력, '--출력', 나쁜]);
  assert.equal(q.status, 2); assert.match(q.stderr, /SECRET_DETECTED/); assert.equal(fs.existsSync(나쁜), false);
  // 결과 값에 PII가 섞이면 파일을 쓰기 전에 거절한다(부분 쓰기 없음)
  const 원래 = 벤.실험판정;
  t.after(() => { 벤.실험판정 = 원래; });
  벤.실험판정 = (입) => ({ ...원래(입), 메모: '담당 owner@example.com' });
  const 결과2 = path.join(x.폴더, `res-${hex()}.json`);
  const 원로그 = console.log; const 찍힘 = []; console.log = (...a) => 찍힘.push(a.join(' '));
  try { await assert.rejects(벤CLI.주(['채점', '--종류', '실험', '--입력', x.출력, '--출력', 결과2, '--json']), (e) => e.코드 === 'PII_DETECTED'); } finally { console.log = 원로그; }
  assert.equal(fs.existsSync(결과2), false, '검사 실패면 파일을 만들지 않는다');
  assert.deepEqual(찍힘, []);
  assert.ok(!fs.readdirSync(x.폴더).some((f) => /\.write\.lock$/.test(f)));
});

test('GD2 Windows 비밀 파일 ACL: blind-key(본 파일 · 덮어쓰기 임시 · 백업 경유)는 상속을 끊고 현재 사용자만 전체 제어, icacls 실패면 파일을 지우고 종료 2', { skip: process.platform !== 'win32' && 'Windows 전용(ACL)' }, (t) => {
  const 폴더 = 임시(t);
  const acl = (p) => spawnSync('icacls', [p], { encoding: 'utf8' }).stdout;
  const x = 준비(t, 'chief', { 폴더, 이름: 'acl' });
  const 나 = 현재계정();
  const 볼 = (p) => {
    const 글 = acl(p);
    const 줄 = 글.split(/\r?\n/).map((l) => l.replace(p, '').trim()).filter((l) => /:\(/.test(l));
    assert.ok(줄.length >= 1, 글);
    assert.ok(!줄.some((l) => /\(I\)/.test(l)), `상속 ACE가 남았다: ${글}`);
    assert.equal(줄.length, 1, `현재 사용자 한 줄만 있어야 한다: ${글}`);
    assert.match(줄[0], /\(F\)/);
    // GA10: USERNAME 부분 문자열이 아니라 System32 whoami /user가 준 정확한 계정(도메인\사용자) 또는 SID와 ACE 주체가 같아야 한다
    const 주체 = 줄[0].slice(0, 줄[0].lastIndexOf(':(')).toLowerCase();
    assert.ok([나.계정, 나.sid, `*${나.sid}`].map((v) => v.toLowerCase()).includes(주체), `ACE 주체(${주체})가 현재 계정(${나.계정}) · SID(${나.sid})가 아니다: ${글}`);
  };
  const 격리없음 = (dir) => assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith('.synk-key-stage-')), `빈 격리 폴더가 남았다: ${fs.readdirSync(dir).join(', ')}`);
  볼(x.키경로);
  격리없음(폴더);
  // 평가자 폴더 파일은 기본 상속 권한 그대로
  assert.match(acl(path.join(x.출력, 'eval-sheet.json')), /\(I\)/);
  // --덮어쓰기(격리 폴더 임시본 · 백업본 → rename)도 잠긴 ACL을 유지한다
  벤.초기화({ 축: 'chief', 출력: x.출력, 시드: 'seed-2', 덮어쓰기: true });
  볼(x.키경로);
  격리없음(폴더);
  // icacls 실패 주입: 키를 지우고 WRITE_FAILED, 평가자 폴더 · 락 · 빈 격리 폴더도 남기지 않는다
  const 전 = 벤.시험용권한명령바꾸기('shift-bench-no-such-icacls');
  try {
    const 출력 = path.join(폴더, 'acl-fail');
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력 }), (e) => e.코드 === 'WRITE_FAILED' && e.종료 === 2 && /권한/.test(e.message));
    assert.equal(fs.existsSync(`${출력}.blind-key.json`), false);
    assert.equal(fs.existsSync(출력), false);
    assert.ok(!fs.readdirSync(폴더).some((f) => /\.(write\.lock|tmp|bak)$/.test(f)));
    격리없음(폴더);
    // GA10: --덮어쓰기 중 icacls 실패 — 기존 본 파일(키 · 평가자 폴더 3파일)은 한 바이트도 바뀌지 않고 임시 · 백업 · 락 · 격리 폴더가 남지 않는다
    const 덮을것 = [x.키경로, ...['사전등록.json', 'manifest.json', 'eval-sheet.json'].map((f) => path.join(x.출력, f))];
    const 전해시 = 덮을것.map(파일해시);
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력: x.출력, 시드: 'seed-3', 덮어쓰기: true }), (e) => e.코드 === 'WRITE_FAILED' && e.종료 === 2 && /권한/.test(e.message));
    assert.deepEqual(덮을것.map(파일해시), 전해시, '덮어쓰기 icacls 실패 뒤 기존 4파일 SHA-256 불변');
    assert.deepEqual(fs.readdirSync(x.출력).sort(), ['eval-sheet.json', 'manifest.json', '사전등록.json'].sort(), '평가자 폴더에 임시본 · 백업본이 남지 않는다');
    assert.ok(!fs.readdirSync(폴더).some((f) => /\.(write\.lock|tmp|bak)$/.test(f)));
    격리없음(폴더);
  } finally { 벤.시험용권한명령바꾸기(전); }
  볼(x.키경로);
  // GB4: whoami가 실패하면 USERNAME으로 물러서지 않고 WRITE_FAILED — 키 · 평가자 폴더를 만들지 않는다
  const 전사용자 = 벤.시험용사용자명령바꾸기('shift-bench-no-such-whoami');
  try {
    const 출력 = path.join(폴더, 'sid-fail');
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력 }), (e) => e.코드 === 'WRITE_FAILED' && e.종료 === 2 && /SID/.test(e.message) && /물러서지 않는다/.test(e.message));
    assert.equal(fs.existsSync(`${출력}.blind-key.json`), false);
    assert.equal(fs.existsSync(출력), false);
    격리없음(폴더);
  } finally { 벤.시험용사용자명령바꾸기(전사용자); }
});

test('GD3 출력 폴더(와 하위)에 이미 *.blind-key.json이 있으면 초기화를 거절한다(평가/1차 → 상위 평가 지정)', (t) => {
  const 폴더 = 임시(t);
  const 평가 = path.join(폴더, '평가');
  const 일차 = 벤.초기화({ 축: 'chief', 출력: path.join(평가, '1차') });
  assert.equal(일차.키출력, path.join(벤.실경로(평가), '1차.blind-key.json'));
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: 평가 }), 'USAGE');
  assert.equal(fs.existsSync(path.join(평가, 'eval-sheet.json')), false);
  assert.equal(fs.existsSync(`${평가}.blind-key.json`), false);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 평가, '--덮어쓰기']);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /blind-key/);
  // 더 깊은 하위 · 이름이 blind-key.json인 키도 잡는다
  const 깊은 = path.join(폴더, 'deep'); fs.mkdirSync(path.join(깊은, 'a', 'b'), { recursive: true });
  fs.writeFileSync(path.join(깊은, 'a', 'b', 'blind-key.json'), '{}');
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: 깊은 }), 'USAGE');
  // 키가 없는 기존 폴더는 그대로 허용
  const 빈 = path.join(폴더, 'empty'); fs.mkdirSync(빈);
  assert.doesNotThrow(() => 벤.초기화({ 축: 'chief', 출력: 빈 }));
});

test('GA2 · GB1 · GB2 키 혼입: 이름과 무관한 내용 탐지(평가/채점키.json) · 깊이 제한 없음 · 상위 평가자 폴더 안 기본 키(평가 → 평가/2차) 거절 · 읽기 오류 fail-closed', (t) => {
  const 폴더 = 임시(t);
  // ① GA3: --키출력 이름은 blind-key.json · *.blind-key.json만 받는다 — 채점키.json · 확장자 없음 · 임의 확장자 · manifest.json은 아무것도 만들기 전에 INVALID_KEY_PATH
  const 평가 = path.join(폴더, '평가');
  for (const 이름 of ['채점키.json', '채점키', '채점키.dat', 'manifest.json', 'blind-key.json.txt', 'xblind-key.json']) {
    const 키 = path.join(폴더, '키보관', 이름);
    무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(평가, '1차'), 키출력: 키 }), 'INVALID_KEY_PATH');
    assert.equal(fs.existsSync(path.join(폴더, '키보관')), false, `${이름}: 키 자리를 만들지 않는다`);
    assert.equal(fs.existsSync(평가), false, `${이름}: 평가자 폴더를 만들지 않는다`);
  }
  // P2-3: Windows 예약 문자 · NTFS 대체 스트림(콜론)이 든 이름은 이름식(*.blind-key.json)을 통과해도 아무것도 만들기 전에 INVALID_KEY_PATH
  // (keys/manifest.json:x.blind-key.json이 0바이트 manifest.json을 남기지 않는다)
  for (const 이름 of ['manifest.json:x.blind-key.json', 'a<b.blind-key.json', 'a>b.blind-key.json', 'a"b.blind-key.json', 'a|b.blind-key.json', 'a?b.blind-key.json', 'a*b.blind-key.json', 'a\x01b.blind-key.json', 'a\tb.blind-key.json']) {
    const 키 = path.join(폴더, 'keys', 이름);
    무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(평가, '1차'), 키출력: 키 }), 'INVALID_KEY_PATH');
    assert.equal(fs.existsSync(path.join(폴더, 'keys')), false, `${JSON.stringify(이름)}: 키 자리(keys · keys/manifest.json)를 만들지 않는다`);
    assert.equal(fs.existsSync(평가), false, `${JSON.stringify(이름)}: 평가자 폴더를 만들지 않는다`);
  }
  const 콜론 = 돌려(['초기화', '--축', 'chief', '--출력', path.join(평가, '1차'), '--키출력', path.join(폴더, 'keys', 'manifest.json:x.blind-key.json')]);
  assert.equal(콜론.status, 2, 콜론.stderr); assert.match(콜론.stderr, /INVALID_KEY_PATH/);
  assert.equal(fs.existsSync(path.join(폴더, 'keys', 'manifest.json')), false, '0바이트 manifest.json을 남기지 않는다');
  assert.equal(fs.existsSync(path.join(폴더, 'keys')), false);
  const 거절 = 돌려(['초기화', '--축', 'chief', '--출력', path.join(평가, '1차'), '--키출력', path.join(폴더, '키보관', '채점키')]);
  assert.equal(거절.status, 2, 거절.stderr); assert.match(거절.stderr, /INVALID_KEY_PATH/);
  // 대소문자 무시: BLIND-KEY.JSON · 1차.Blind-Key.Json은 받는다
  for (const [i, 이름] of ['BLIND-KEY.JSON', '1차.Blind-Key.Json'].entries()) {
    const r = 벤.초기화({ 축: 'chief', 출력: path.join(폴더, `대소문자출력${i}`), 키출력: path.join(폴더, `대소문자키${i}`, 이름) });
    assert.equal(읽(r.키출력).종류, 'blind-key');
  }
  // 손으로 이름을 바꾼 기존 키: 규격 이름(평가밖/1차.blind-key.json)으로 만든 키를 평가/채점키.json으로 옮겨 두면, 이름이 blind-key가 아니어도 내용으로 잡는다
  const 일차 = 벤.초기화({ 축: 'chief', 출력: path.join(평가, '1차'), 키출력: path.join(폴더, '평가밖', '1차.blind-key.json') });
  assert.equal(읽(일차.키출력).종류, 'blind-key');
  fs.renameSync(일차.키출력, path.join(평가, '채점키.json'));
  일차.키출력 = path.join(평가, '채점키.json');
  assert.throws(() => 벤.초기화({ 축: 'chief', 출력: 평가 }), (e) => e.코드 === 'USAGE' && e.종료 === 2 && /채점키\.json/.test(e.message));
  assert.equal(fs.existsSync(path.join(평가, 'eval-sheet.json')), false);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', 평가]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /blind-key/);
  // 커스텀 이름의 임시본 · 백업본 조각(깨진 JSON)도 내용으로 잡는다
  const 조각 = path.join(폴더, '조각'); fs.mkdirSync(조각);
  fs.writeFileSync(path.join(조각, '채점키.json.1234-abcd.bak'), '{"판":"shift-bench/v1","종류":"blind-key","nonce":"');
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: 조각 }), 'USAGE');
  // P2-4: 이름 규칙 도입 전 첫 판이 임의 이름(확장자 없는 평가/채점키 · 평가/채점키.dat · 채점키.txt)으로 만든 키도 내용으로 잡는다
  for (const 이름 of ['채점키', '채점키.dat', '채점키.txt']) {
    const 첫판 = path.join(폴더, `첫판-${이름}`); fs.mkdirSync(path.join(첫판, '평가'), { recursive: true });
    fs.copyFileSync(일차.키출력, path.join(첫판, '평가', 이름));
    assert.throws(() => 벤.초기화({ 축: 'chief', 출력: 첫판 }), (e) => e.코드 === 'USAGE' && e.종료 === 2 && e.message.includes(path.join('평가', 이름)), 이름);
    assert.equal(fs.existsSync(path.join(첫판, 'eval-sheet.json')), false, `${이름}: 거절 전에 평가자 파일을 쓰지 않는다`);
  }
  {
    const 첫판CLI = path.join(폴더, '첫판-cli'); fs.mkdirSync(path.join(첫판CLI, '평가'), { recursive: true });
    fs.copyFileSync(일차.키출력, path.join(첫판CLI, '평가', '채점키'));
    const c = 돌려(['초기화', '--축', 'chief', '--출력', 첫판CLI]);
    assert.equal(c.status, 2, c.stderr); assert.match(c.stderr, /blind-key/);
  }
  // 종류 표식만 있고 키 본문 표식이 없는 비-JSON 글(예: 규격 설명 메모) · 미디어 같은 이진 파일은 오탐하지 않는다
  const 메모 = path.join(폴더, '메모'); fs.mkdirSync(메모);
  fs.writeFileSync(path.join(메모, '설명.txt'), '키 파일은 "종류": "blind-key" 꼴이다.\n');
  fs.writeFileSync(path.join(메모, '그림.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
  assert.doesNotThrow(() => 벤.초기화({ 축: 'chief', 출력: 메모 }));
  // ② 깊이 제한 없음: 12단 아래 커스텀 이름 키도 잡는다
  const 깊은 = path.join(폴더, 'deep'); const 끝 = path.join(깊은, ...Array.from({ length: 12 }, (_, i) => `d${i}`));
  fs.mkdirSync(끝, { recursive: true });
  fs.copyFileSync(일차.키출력, path.join(끝, 'notes.json'));
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: 깊은 }), 'USAGE');
  // 키가 아닌 JSON(평가자 폴더 3파일 · 아무 JSON)은 오탐하지 않는다
  const 남 = path.join(폴더, 'plain'); fs.mkdirSync(path.join(남, 'x'), { recursive: true });
  쓰(path.join(남, 'x', 'memo.json'), { 종류: 'memo' }); fs.writeFileSync(path.join(남, 'broken.json'), '{ not json');
  assert.doesNotThrow(() => 벤.초기화({ 축: 'chief', 출력: 남 }));
  // ③ GB1 상위 평가자 폴더: 평가B를 먼저 초기화한 뒤 평가B/2차를 초기화하면 기본 키 평가B/2차.blind-key.json이 평가자 폴더 평가B 안에 생기므로 KEY_IN_OUTPUT_DIR
  const 평가B = path.join(폴더, '평가B');
  벤.초기화({ 축: 'chief', 출력: 평가B });
  const 이차 = path.join(평가B, '2차');
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: 이차 }), 'KEY_IN_OUTPUT_DIR');
  assert.equal(fs.existsSync(이차), false, '거절 전에 아무 폴더도 만들지 않는다');
  assert.equal(fs.existsSync(path.join(평가B, '2차.blind-key.json')), false);
  const q = 돌려(['초기화', '--축', 'chief', '--출력', 이차]);
  assert.equal(q.status, 2, q.stderr); assert.match(q.stderr, /KEY_IN_OUTPUT_DIR/);
  // 더 깊은 하위(평가B/a/b/3차)도 조상 평가B가 평가자 폴더라 거절, 키를 평가자 폴더 바깥에 따로 주면 허용
  무효코드(() => 벤.초기화({ 축: 'chief', 출력: path.join(평가B, 'a', 'b', '3차') }), 'KEY_IN_OUTPUT_DIR');
  const 키자리 = path.join(폴더, 'keys', '2차.blind-key.json');
  assert.doesNotThrow(() => 벤.초기화({ 축: 'chief', 출력: 이차, 키출력: 키자리 }));
  assert.ok(fs.existsSync(키자리));
  // ④ GB2 fail-closed: 하위 폴더를 읽을 수 없으면(권한 거부) 건너뛰지 않고 INVALID_PATH로 초기화를 멈춘다
  const 잠김부모 = path.join(폴더, 'locked-parent'); const 잠김 = path.join(잠김부모, 'secret'); fs.mkdirSync(잠김, { recursive: true });
  let 잠금됨 = false; let 풀기 = () => {};
  if (process.platform === 'win32') {
    const { sid } = 현재계정();
    const icacls = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe');
    잠금됨 = spawnSync(icacls, [잠김, '/deny', `*${sid}:(OI)(CI)(RD)`], { encoding: 'utf8' }).status === 0;
    풀기 = () => spawnSync(icacls, [잠김, '/remove:d', `*${sid}`], { encoding: 'utf8' });
  } else if (typeof process.getuid === 'function' && process.getuid() !== 0) {
    fs.chmodSync(잠김, 0o000); 잠금됨 = true;
    풀기 = () => fs.chmodSync(잠김, 0o755);
  }
  try {
  if (잠금됨) {
    let 읽힘 = true; try { fs.readdirSync(잠김); } catch { 읽힘 = false; }
    if (!읽힘) {
      무효코드(() => 벤.초기화({ 축: 'chief', 출력: 잠김부모 }), 'INVALID_PATH');
      assert.equal(fs.existsSync(path.join(잠김부모, 'eval-sheet.json')), false);
      assert.equal(fs.existsSync(`${잠김부모}.blind-key.json`), false);
    } else t.diagnostic('권한 거부가 적용되지 않아(관리자 등) fail-closed 하위 시험을 건너뛴다');
  } else t.diagnostic('권한 거부 폴더를 만들 수 없어 fail-closed 하위 시험을 건너뛴다');
  } finally { 풀기(); } // 임시 폴더 정리(rmSync) 전에 권한 거부를 푼다
});

test('GD4 락 · 기본 키 경로는 기존 최하위 조상까지 realpath.native로 풀어 별칭(8.3 · 접합점)과 긴 이름이 같은 락 · 같은 키를 쓴다', (t) => {
  const 폴더 = 임시(t);
  const 진짜 = path.join(폴더, 'shift-bench-long-folder-name'); fs.mkdirSync(진짜);
  const 별칭들 = [];
  try { fs.symlinkSync(진짜, path.join(폴더, 'jn'), 'junction'); 별칭들.push(path.join(폴더, 'jn')); } catch { /* 권한 없음 */ }
  if (process.platform === 'win32') {
    const r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"for %I in ("${진짜}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true });
    const 짧은 = (r.stdout || '').trim();
    if (!r.error && r.status === 0 && path.basename(짧은).includes('~') && fs.existsSync(짧은)) 별칭들.push(짧은);
  }
  if (!별칭들.length) { t.skip('접합점 · 8.3 별칭을 만들 수 없다'); return; }
  for (const 별칭 of 별칭들) {
    t.diagnostic(`별칭: ${별칭}`);
    assert.equal(벤.실경로(path.join(별칭, 'none', 'x')), path.join(fs.realpathSync.native(진짜), 'none', 'x'));
    const 긴락 = 벤.락잡기([path.join(진짜, 'out')]);
    try {
      assert.throws(() => 벤.락잡기([path.join(별칭, 'out')]), (e) => e.코드 === 'LOCKED', '별칭 경로도 같은 락 파일');
    } finally { 벤.락풀기(긴락); }
    const 짧은락 = 벤.락잡기([path.join(별칭, 'out')]);
    try { assert.equal(벤.경로키(짧은락[0]), 벤.경로키(`${path.join(fs.realpathSync.native(진짜), 'out')}.write.lock`)); } finally { 벤.락풀기(짧은락); }
  }
  // 기본 키 경로: 8.3 별칭으로 초기화해도 긴 실경로 옆에 키를 둔다(접합점은 구간 검사로 거절되므로 8.3만)
  const 짧은 = 별칭들.find((p) => path.basename(p).includes('~'));
  if (짧은) {
    const r = 벤.초기화({ 축: 'chief', 출력: path.join(짧은, 'out') });
    assert.equal(r.키출력, `${path.join(fs.realpathSync.native(진짜), 'out')}.blind-key.json`);
    assert.ok(fs.existsSync(path.join(진짜, 'out.blind-key.json')));
    쓰(path.join(진짜, 'out', 'eval-sheet.json'), 실험채우기(읽(path.join(진짜, 'out', 'eval-sheet.json')), 읽(r.키출력), 기본실험표.chief));
    assert.equal(돌려(['채점', '--종류', '실험', '--입력', path.join(짧은, 'out')]).status, 0, '채점 기본 키도 실경로 형제 파일');
  }
});

test('GD5 유니코드 이메일(담당@상점.한국)도 입력 · 출력 · 가림 · 경로에서 PII로 잡고, 식별자 · URL은 오탐하지 않는다', (t) => {
  for (const 메일 of ['담당@상점.한국', '사장님@가게.example.com', 'owner@example.com', 'тест@пример.рф']) {
    무효코드(() => 벤.개인정보검사({ 요약: `연락 ${메일}` }), 'PII_DETECTED');
    assert.ok(!벤.가림(`연락 ${메일} 끝`).includes(메일), `${메일} 가림`);
    무효코드(() => 벤.경로검사(path.join(os.tmpdir(), 메일, 'x.json')), 'PII_DETECTED');
    무효코드(() => 벤.재현판정(재현기본({ 요약: `문의 ${메일}` })), 'PII_DETECTED');
  }
  // GB8: RFC 5322 인용 로컬파트("QA 팀"@example.org · "john..doe"@example.com)도 PII로 잡고 가린다
  for (const 메일 of ['"QA 팀"@example.org', '"john..doe"@example.com', '"a b"@상점.한국']) {
    무효코드(() => 벤.개인정보검사({ 요약: `연락 ${메일}` }), 'PII_DETECTED');
    무효코드(() => 벤.개인정보검사([`문의는 ${메일}로`]), 'PII_DETECTED');
    const 가린 = 벤.가림(`연락 ${메일} 끝`);
    assert.ok(!가린.includes('example') && !가린.includes('상점.한국'), `${메일} 가림: ${가린}`);
  }
  // GA15: 인용부 안에 @ · 이스케이프 따옴표가 있는 로컬파트("a@b"@example.org · "x\"y"@example.org)도 통째로 잡고 가린다
  for (const 메일 of ['"a@b"@example.org', '"x\\"y"@example.org', '"팀@본사 담당"@상점.한국']) {
    무효코드(() => 벤.개인정보검사({ 요약: `연락 ${메일}` }), 'PII_DETECTED');
    무효코드(() => 벤.경로검사(path.join(os.tmpdir(), 메일.replace(/"/g, ''), 'x.json')), 'PII_DETECTED');
    const 가린 = 벤.가림(`연락 ${메일} 끝`);
    assert.ok(!가린.includes('example') && !가린.includes('상점.한국') && !가린.includes('a@b') && !가린.includes('본사'), `${메일} 가림: ${가린}`);
  }
  for (const 정상 of ['shortform@v1#1a2b3c4d','https://cafe.example.com/@가게', 'model@v2', '팀@회의 메모', 'c4b_motif@P01-S01', 'https://example.com/a@b', '"인용" @ 메모']) {
    assert.doesNotThrow(() => 벤.개인정보검사({ 하네스: 정상 }), 정상);
  }
  const 폴더 = 임시(t);
  const p = 돌려(['초기화', '--축', 'chief', '--출력', path.join(폴더, '담당@상점.한국', 'out')]);
  assert.equal(p.status, 2, p.stderr); assert.match(p.stderr, /PII_DETECTED/); assert.ok(!p.stderr.includes('담당@상점.한국') && !p.stdout.includes('담당@상점.한국'));
});

test('GD8 동결칸: 기준대안판본.모델 · 도구명 · 요금제 · 비용단위에 장기 하드웨어가 들어가면 FROZEN_CATEGORY(종료 2)', () => {
  assert.equal(벤.재현판정(재현기본()).통과, true);
  for (const k of ['모델', '도구명', '요금제', '비용단위']) {
    무효코드(() => 벤.재현판정(재현기본({ 기준대안판본: { ...벤.판본.creatify, [k]: 'AI 집사 기기 전용 모델' } })), 'FROZEN_CATEGORY');
  }
  // 고정 판본 13건 자체는 동결어가 없다(사전등록 동결 검사 통과)
  for (const 축 of 벤.축목록) assert.doesNotThrow(() => 벤.배정만들기({ 축, 시드: 's' }));
});

test('GD10 재현판정: 기준대안판본.재생성포함여부 false면 비용 개선만으로 「재현 통과」가 나오지 않는다', () => {
  const 비용만 = (재생성포함여부) => 벤.재현판정(재현기본({ 비용: { 전: 12, 후: 6, 통화: 'USD', 단위: '완성품 1편' }, 시간: { 전: 10, 후: 10 }, 실패율: { 전: 10, 후: 10 }, 기준대안판본: { ...벤.판본.creatify, 재생성포함여부 } }));
  const 참 = 비용만(true);
  assert.equal(참.기술돌파, '재현 통과'); assert.deepEqual(참.개선지표, ['비용']);
  const 거짓 = 비용만(false);
  assert.equal(거짓.기술돌파, '주장'); assert.equal(거짓.통과, false); assert.deepEqual(거짓.개선지표, []);
  assert.ok(거짓.까닭.some((c) => /재생성포함여부/.test(c)), 거짓.까닭.join(' / '));
  // 다른 지표(시간) 개선이 있으면 재생성포함여부 false여도 그 지표로 통과하고 비용은 근거에서 빠진다
  const 시간도 = 벤.재현판정(재현기본({ 비용: { 전: 12, 후: 6 }, 시간: { 전: 10, 후: 5 }, 실패율: { 전: 10, 후: 10 }, 기준대안판본: { ...벤.판본.creatify, 재생성포함여부: false } }));
  assert.equal(시간도.통과, true); assert.deepEqual(시간도.개선지표, ['시간']);
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /재생성포함여부[^\n]*false[^\n]*비용/);
});

test('GD11 정확히 50%(2/60 · 1/60 · 1/60 대 4/60 · 2/60 · 2/60)인 정상 서명 결과는 실험관문 · 전이내보내기에서 50% 초과로 오판되지 않는다', (t) => {
  const x = 준비(t, 'chief', { 기회: 기회A });
  const ids = ['ch-morning-triage', 'ch-inquiry-draft', 'ch-research-brief'];
  const 표 = Object.fromEntries(ids.map((id, i) => [id, { 실험: [2 / 60, 1 / 60, 1 / 60][i], 대안: [4 / 60, 2 / 60, 2 / 60][i], 결과: '승' }]));
  const r = 벤.실험판정({ 시트: 실험채우기(x.시트, x.키, 표고침('chief', 표)), 사전등록: x.사전등록, 키: x.키 });
  assert.equal(r.통과, true, r.까닭.join(' / '));
  assert.equal(r.요약.수정시간비율, 0.5);
  assert.deepEqual(벤.실험관문(r.실험).까닭, [], '9칸 Number 재검도 같은 허용 오차');
  assert.doesNotThrow(() => 벤.전이내보내기(전이기본(x, r)));
  // 실제 초과는 9칸 재검과 과업결과 정확 재집계가 여전히 잡는다
  assert.ok(벤.실험관문({ ...r.실험, 사람수정분_실험: r.실험.사람수정분_실험 * 1.001 }).까닭.length > 0);
});

test('GD13 motif0 카테고리 임의 배분(10명 = 3 · 4 · 3): 초기화(--카테고리배분)와 채점 모두 지원, 3명 미만 · 합 불일치 · 다른 축은 USAGE', (t) => {
  const 배분 = { work_chief: 3, routine_coach: 4, warm_companion: 3 };
  const x = 준비(t, 'motif0', { 참가자수: 10, 과업수: 10, 카테고리배분: 배분 });
  const 셈 = (목록) => 목록.reduce((a, p) => ({ ...a, [p.카테고리]: (a[p.카테고리] || 0) + 1 }), {});
  assert.deepEqual(셈(x.시트.참가자), 배분);
  assert.deepEqual(x.사전등록.카테고리배분, 배분);
  assert.doesNotThrow(() => 벤.봉인검증({ 시트: x.시트, 사전등록: x.사전등록, 키: x.키, manifest: x.manifest }));
  const r = 벤.모티프0채점({ 시트: 모티프시트채우기(x), 사전등록: x.사전등록, 키: x.키, manifest: x.manifest });
  assert.equal(r.통과, true, r.까닭.join(' / ')); assert.deepEqual(r.지표.카테고리별, 배분);
  // 기본(배분 없음)은 기존 균등 순환 그대로 · 사전등록에 칸이 없다
  const 기본 = 준비(t, 'motif0', { 참가자수: 10, 과업수: 10, 이름: 'default' });
  assert.deepEqual(셈(기본.시트.참가자), { work_chief: 4, routine_coach: 3, warm_companion: 3 });
  assert.ok(!('카테고리배분' in 기본.사전등록));
  // 사전등록 배분 변조(재배정 불일치)와 시트 카테고리 변조는 거절
  const 고친 = 복제(x.사전등록); 고친.카테고리배분 = { work_chief: 4, routine_coach: 3, warm_companion: 3 }; const { sha256: _, ...본 } = 고친;
  assert.throws(() => 벤.봉인검증({ 시트: x.시트, 사전등록: { ...본, sha256: 벤.정규해시(본) }, 키: x.키 }), (e) => e.종료 === 2);
  // GA11: 키의 preregHash · assignmentId와 시트의 keyHash · assignmentId까지 바뀐 사전등록에 모두 맞춰도(해시 사슬 정합)
  //        시드 · 사전등록으로 다시 계산한 배정이 키 배정(3 · 4 · 3)과 달라 KEY_MISMATCH(배정 변조)로 거절된다
  {
    const 새등록 = { ...본, sha256: 벤.정규해시(본) };
    const 지문 = (() => { const v = 복제(새등록); delete v.sha256; delete v.등록ID; return 벤.정규해시(v); })();
    const 새키 = 복제(x.키);
    새키.preregHash = 벤.정규해시(새등록);
    새키.assignmentId = 벤.정규해시({ 판: 벤.판, 축: 'motif0', 계획지문: 지문, 시드: 새키.시드, 배정: 새키.배정 });
    const 새시트 = { ...복제(x.시트), assignmentId: 새키.assignmentId, keyHash: 벤.정규해시(새키) };
    assert.throws(() => 벤.봉인검증({ 시트: 새시트, 사전등록: 새등록, 키: 새키 }), (e) => e.코드 === 'KEY_MISMATCH' && e.종료 === 2 && /다시 계산한 배정과 다르다/.test(e.message), '해시 사슬을 모두 맞춰도 배정 재계산 불일치로 거절');
  }
  const 시트변조 =모티프시트채우기(x); const 바꿀 = 시트변조.참가자.find((p) => p.카테고리 === 'routine_coach'); 바꿀.카테고리 = 'work_chief';
  무효코드(모채점(x, 시트변조), 'INVALID_BENCHMARK');
  // CLI --카테고리배분
  const 폴더 = 임시(t);
  const ok = 돌려(['초기화', '--축', 'motif0', '--출력', path.join(폴더, 'm'), '--참가자수', '10', '--카테고리배분', 'work_chief:3,routine_coach:4,warm_companion:3', '--json']);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(셈(읽(path.join(폴더, 'm', 'eval-sheet.json')).참가자), 배분);
  for (const [args, 이름] of [
    [['--축', 'motif0', '--참가자수', '10', '--카테고리배분', 'work_chief:2,routine_coach:5,warm_companion:3'], '3명 미만'],
    [['--축', 'motif0', '--참가자수', '10', '--카테고리배분', 'work_chief:3,routine_coach:3,warm_companion:3'], '합 불일치'],
    [['--축', 'motif0', '--참가자수', '10', '--카테고리배분', 'work_chief:3,routine_coach:4,ghost:3'], '모르는 카테고리'],
    [['--축', 'motif0', '--카테고리배분', 'work_chief=3;routine_coach=3'], '꼴 오류'],
    // GB10: 프로토타입 오염 키(__proto__ · constructor)는 화이트리스트 밖이라 USAGE(코어에 닿기 전에 거절)
    [['--축', 'motif0', '--참가자수', '10', '--카테고리배분', '__proto__:3,work_chief:3,routine_coach:4,warm_companion:3'], '__proto__'],
    [['--축', 'motif0', '--참가자수', '10', '--카테고리배분', 'constructor:3,work_chief:3,routine_coach:4'], 'constructor'],
    [['--축', 'chief', '--카테고리배분', 'work_chief:3,routine_coach:3,warm_companion:3'], 'motif0 전용'],
  ]) {
    const 출력 = path.join(폴더, `bad-${이름}`);
    const p = 돌려(['초기화', ...args, '--출력', 출력]);
    assert.equal(p.status, 2, `${이름}: ${p.stderr}`); assert.match(p.stderr, /USAGE/); assert.equal(fs.existsSync(출력), false);
  }
});

test('GD14 쌍대 비교 제시 순서: 집합이 같아도 blind-key 비교순서와 배열 순서가 다르면 종료 2', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 9, 과업수: 8 });
  const s = 모티프시트채우기(x);
  assert.equal(벤.모티프0채점({ 시트: s, 사전등록: x.사전등록, 키: x.키 }).통과, true);
  const 슬 = s.참가자[0].슬롯[0];
  assert.deepEqual(슬.쌍대.map((q) => q.비교ID), x.키.대응[슬.슬롯ID].비교순서, '시트는 봉인 제시 순서 그대로 나간다');
  const 뒤집 = 복제(s); 뒤집.참가자[0].슬롯[0].쌍대.reverse();
  assert.throws(모채점(x, 뒤집), (e) => e.코드 === 'INVALID_BENCHMARK' && e.종료 === 2 && /제시 순서/.test(e.message));
  const 맞바꿈 = 복제(s); const q = 맞바꿈.참가자[3].슬롯[2].쌍대; [q[0], q[1]] = [q[1], q[0]];
  assert.throws(모채점(x, 맞바꿈), (e) => e.코드 === 'INVALID_BENCHMARK' && /제시 순서/.test(e.message));
});

test('GA6 · GD9 · GA5 · GB7 모티프0 완료율(실제 배정 꼴 10명 × 8슬롯): 미완료 · null 반바넘도 분모에 넣고, 미완료가 대부분인 시트는 몇 건 승리로 통과하지 못하고(필수 4쌍 · 반바넘 >= 80%, 참가자별 주 비교 >= 50%), 실제 과업만으로도 4쌍 · 반바넘 완료가 있어야 한다', (t) => {
  // GA5: 규격상 실제 배정 꼴(10명 × 8슬롯 — 슬롯마다 필수 4쌍 · 반바넘 하나 = 주 비교 80건 · 반바넘 80건)로 본다.
  const 봉인 = () => 모티프입력({ N: 10, K: 8 });
  const 기본 = 벤.모티프0단계판정(봉인());
  assert.equal(기본.통과, true, 기본.까닭.join(' / '));
  assert.equal(기본.지표.완료율['④-b vs ②'].배정, 80); assert.equal(기본.지표.반바넘.배정, 80); assert.equal(기본.지표.반바넘.완료, 80);
  const 주미완 = (p, js) => { for (const j of js) p.과업[j].쌍대.find((q) => q.짝[0] === 'c4b_motif' && q.짝[1] === 'c2_self3').승 = '미완료'; };
  // ① 전원: 슬롯 8개 중 5개의 ④-b vs ② 미완료(완료 3 / 배정 8) → 풀링 30/80 · 참가자별 주 비교 모두 미달
  const 미완많음 = 봉인();
  for (const p of 미완많음.참가자) 주미완(p, [1, 2, 3, 4, 5]);
  미달(미완많음, /④-b vs ② 완료율 30\/80 < 80%/);
  미달(미완많음, /주 비교 완료율 50% 미달/);
  // ② 한 사람만 3 / 8: 풀링(75 / 80 = 94%)은 넘지만 그 참가자 주 비교 완료율 미달
  const 한사람 = 봉인();
  주미완(한사람.참가자[0], [1, 2, 3, 4, 5]);
  const r2 = 미달(한사람, /P01=3\/8/);
  assert.ok(!r2.까닭.some((c) => /④-b vs ② 완료율/.test(c)), r2.까닭.join(' / '));
  // ③ GB7: 배정된 반바넘 응답이 null(미기입)이어도 분모에 들어간다 — 80건 중 24건(30%) null이면 완료 56 / 배정 80 = 70% < 80%
  const 반null = 봉인();
  반null.참가자.slice(0, 8).forEach((p) => { for (const j of [1, 2, 3]) p.과업[j].반바넘 = null; });
  const r3 = 미달(반null, /반바넘 완료율 56\/80 < 80%/);
  assert.equal(r3.지표.반바넘.배정, 80, 'null 반바넘도 배정(분모)에 남는다');
  assert.equal(r3.지표.반바넘.완료, 56);
  // 미완료 문자열도 같은 분모 규칙
  const 반미완 = 봉인();
  반미완.참가자.slice(0, 8).forEach((p) => { for (const j of [1, 2, 3]) p.과업[j].반바넘 = '미완료'; });
  미달(반미완, /반바넘 완료율 56\/80 < 80%/);
  // GA10: 반바넘 칸을 아예 지워도(키 없음) 슬롯마다 배정된 반바넘이라 분모 80이 그대로다 — 24건 키 삭제면 56/80 = 70% 미달
  const 반없음 = 봉인();
  반없음.참가자.slice(0, 8).forEach((p) => { for (const j of [1, 2, 3]) delete p.과업[j].반바넘; });
  const r반없음 = 미달(반없음, /반바넘 완료율 56\/80 < 80%/);
  assert.equal(r반없음.지표.반바넘.배정, 80, '키를 지운 반바넘도 배정(분모)에 남는다');
  assert.equal(r반없음.지표.반바넘.완료, 56);
  // GA10: 주 비교 항목을 쌍대에서 지워도 분모는 인당 슬롯 수(8)다 — 한 사람이 5슬롯의 ④-b vs ②를 지우면 그 참가자 3/8로 미달
  const 주없음 = 봉인();
  for (const j of [1, 2, 3, 4, 5]) { const v = 주없음.참가자[0].과업[j]; v.쌍대 = v.쌍대.filter((q) => !(q.짝[0] === 'c4b_motif' && q.짝[1] === 'c2_self3')); }
  const r주없음 = 미달(주없음, /P01=3\/8/);
  assert.equal(r주없음.지표.완료율['④-b vs ②'].배정, 80, '지운 주 비교도 배정(분모)에 남는다');
  assert.equal(r주없음.지표.완료율['④-b vs ②'].완료, 75);
  // ④ 실제 과업 근거 0: 실제 과업(실제과업여부 true) 슬롯의 쌍대 · 반바넘이 모두 미완료면 실제 과업 완료 비교가 없어 미달
  const 합성만 = 봉인();
  for (const p of 합성만.참가자) for (const v of p.과업.filter((x) => x.실제과업여부)) { for (const q of v.쌍대) q.승 = '미완료'; v.반바넘 = '미완료'; }
  const r4 = 미달(합성만, /④-b vs ② 실제 과업\(실제과업여부 true\) 완료 비교가 없다/);
  assert.ok(r4.까닭.some((c) => /반바넘 실제 과업/.test(c)));
  assert.ok(r4.지표.완료율['④-b vs ②'].실제과업완료 === 0);
  // GA14: 주 비교가 인당 2건뿐인 축약 입력(10슬롯 중 8슬롯에 ④-b vs ② 항목 없음)은 분모가 인당 10 · 전체 100이라 통과하지 못한다
  const 축약 = 모티프입력();
  for (const p of 축약.참가자) p.과업.slice(2).forEach((v) => { v.쌍대 = v.쌍대.filter((q) => !(q.짝[0] === 'c4b_motif' && q.짝[1] === 'c2_self3')); });
  const r축약 = 미달(축약, /④-b vs ② 완료율 20\/100 < 80%/);
  assert.ok(r축약.까닭.some((c) => /주 비교 완료율 50% 미달/.test(c)), r축약.까닭.join(' / '));
  // 규격 209행 갈래에 같은 규칙이 있다
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /완료율[^\n]*0\.80/); assert.match(규격, /실제과업여부 === true/);
});

test('A4 · GA5 봉인 시트 경로(모티프0채점): 미기입 반바넘 선택: null 30%(24/80)면 완료율 70%로 80% 관문 미달, 주 비교 미기입도 같은 분모', (t) => {
  const x = 준비(t, 'motif0', { 참가자수: 10, 과업수: 8 });
  const 슬롯수 = x.시트.참가자.reduce((a, p) => a + p.슬롯.length, 0);
  assert.equal(슬롯수, 80, '10명 × 8슬롯');
  const 채움 = 모티프시트채우기(x);
  const ok = 벤.모티프0채점({ 시트: 채움, 사전등록: x.사전등록, 키: x.키, manifest: x.manifest });
  assert.equal(ok.통과, true, ok.까닭.join(' / '));
  assert.equal(ok.지표.반바넘.배정, 80); assert.equal(ok.지표.반바넘.완료, 80);
  // 평가자가 반바넘 24칸(30%)을 비워 둠(봉인 시트 기본값 선택: null 그대로)
  const 빈칸 = 복제(채움); let 비움 = 0;
  for (const p of 빈칸.참가자.slice(0, 8)) for (const 슬 of p.슬롯.slice(0, 3)) { 슬.반바넘.선택 = null; 비움 += 1; }
  assert.equal(비움, 24);
  const r = 벤.모티프0채점({ 시트: 빈칸, 사전등록: x.사전등록, 키: x.키, manifest: x.manifest });
  assert.equal(r.통과, false);
  assert.ok(r.까닭.some((c) => /반바넘 완료율 56\/80 < 80%/.test(c)), r.까닭.join(' / '));
  assert.equal(r.지표.반바넘.배정, 80); assert.equal(r.지표.반바넘.완료, 56);
  // 주 비교(④-b vs ②) 선택을 슬롯 8개 중 5개 비운 참가자 1명: 풀링 75/80은 넘고 그 참가자만 3/8 미달
  const 주빈칸 = 복제(채움);
  const p0 = 주빈칸.참가자[0];
  for (const 슬 of p0.슬롯.slice(0, 5)) {
    const d = x.키.대응[슬.슬롯ID];
    const q = 슬.쌍대.find((v) => d.비교[v.비교ID].앞조건 === 'c4b_motif' && d.비교[v.비교ID].뒤조건 === 'c2_self3');
    q.선택 = null;
  }
  const r2 = 벤.모티프0채점({ 시트: 주빈칸, 사전등록: x.사전등록, 키: x.키 });
  assert.equal(r2.통과, false);
  assert.ok(r2.까닭.some((c) => new RegExp(`${p0.참가자ID}=3/8`).test(c)), r2.까닭.join(' / '));
  assert.ok(!r2.까닭.some((c) => /④-b vs ② 완료율/.test(c)), r2.까닭.join(' / '));
});

test('GA4 · GA5 규격: 덮어쓰기 중단 뒤 3종 정합 복구 안내 · 라벨 격리 범위와 공통 초안 반복 노출 한계를 적는다', () => {
  const 규격 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', 'SHIFT_벤치마크_규격.md'), 'utf8');
  assert.match(규격, /라벨 격리 범위와 공통 초안 반복 노출 한계/);
  assert.match(규격, /3종/); assert.match(규격, /복구 불가/);
  assert.match(규격, /MANIFEST_MISSING/);
  // GA8: 락 정리는 프로세스 부재 확인(0번) 바로 다음 · 재초기화 앞, GA4: 응답이 든 시트 · .bak은 지우거나 덮기 전에 별도 보존
  const 절차 = 규격.slice(규격.indexOf('  0. 락 파일의 `pid`'), 규격.indexOf('- **락 · 기본 키 경로 실경로화:**'));
  assert.ok(절차.indexOf('**락 정리(재초기화 전):**') > 0 && 절차.indexOf('**락 정리(재초기화 전):**') < 절차.indexOf('초기화 --덮어쓰기'), '락 정리가 어떤 재초기화보다 앞선다');
  assert.ok(!/맨 마지막에/.test(절차), '락을 맨 마지막에 지우라는 옛 순서가 없다');
  assert.match(절차, /평가자 응답 보존\(먼저\)/); assert.match(절차, /별도 보존 폴더/);
  // A2 · GA7: manifest 수동 복원은 필수 키 전부, 사본 없을 때 「보관 사본과 견준다」 같은 모순 문구 없음
  for (const k of ['`판`', '`종류`', '`축`', '`assignmentId`', '`keyHash`', '`preregHash`', '`기회`']) assert.ok(절차.includes(k), `복원 필수 키 ${k}`);
  assert.ok(!/없으면[^\n]*보관 사본과 반드시 견준다/.test(절차));
  // GA1 · GB1 · GA3 · A1: 출력 꼴 · 상위 평가자 폴더 · 격리 폴더 ACL · 허용 오차 문구
  assert.match(규격, /\{ 기회\?\(바인딩 시\), 실험, 본질잣대, 엔터첫손님부서, 바깥손님근거 \}/);
  assert.match(규격, /KEY_IN_OUTPUT_DIR/);
  assert.match(규격, /빈 격리 폴더 선 ACL 고정 → 생성 → 쓰기 → rename/);
  assert.match(규격, /\(OI\)\(CI\)F/);
  assert.ok(!/실험판정과 같은 허용 오차/.test(규격), '실험판정은 BigInt 정확 비교라 허용 오차가 없다');
});
