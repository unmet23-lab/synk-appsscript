import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import 검사 from '../tools/공개검사.js';

// 봉인 전에는 SYNK_CORTEX_TEST_BIN에 cargo build로 만든 synk-cortex 경로를 준다.
// 시험에서만 별도 핀을 쓰고 실제 다리의 해시, 지원 명령, 프로토콜 검사를 모두 거친다.
const 빌드 = process.env.SYNK_CORTEX_TEST_BIN;
const 핀 = bridge.verifyForCommand(undefined, undefined, 'public-scan');
const 설치시험 = {
  skip: !빌드 && bridge.parseNativeMode() !== 'require' &&
    ['BINARY_NOT_FOUND', 'PIN_NOT_CONFIGURED', 'COMMAND_UNAVAILABLE'].includes(핀.reason) && 핀.reason,
};
const 환경 = mode => ({ ...process.env, SYNK_CORTEX_NATIVE: mode });
const 합 = (...parts) => parts.join('');
const 한국 = 합('010-38', '47-2913'), 몽골 = 합('(+976) 9938 ', '4721');
const 주민 = 합('050315', '-3847291'), 메일 = 합('Kim+test@', 'GMAIL.COM');
const 특허 = 합('【발명의 ', '명칭】'), 표시 = 합('[대외', '비]');
const 정책글 = JSON.stringify({ 판: 1, 허용: [
  { 경로: 'docs/허용.md', 규칙: ['개인메일', '특허', '미발표공모작'], 까닭: '공개 허용 우선순위 시험' },
] });
const 미발표목록글 = JSON.stringify({ version: 1, contests: [
  { id: 'c1', terms: ['은빛정원', 'Blue Moon', 'A1', '고래🐳', 'x'], allowPaths: ['pass/**'] },
  { id: 'Moon2026', terms: ['Moon', 'Σσ', 'a.b*(c)'] },
  { id: 'c3', status: 'published', terms: ['발표완료'] },
] });

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-public-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function 시험다리(t) {
  if (!빌드) return;
  const binDir = 임시(t);
  const pinsPath = path.join(binDir, 'pins.json');
  const bytes = fs.readFileSync(빌드);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  fs.copyFileSync(빌드, path.join(binDir, bridge.hashedBinaryName(sha256)));
  fs.writeFileSync(pinsPath, JSON.stringify({
    schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [bridge.platformKey()]: { sha256, size: bytes.length } },
  }));
  const 실행 = bridge.runNativeCommandSync;
  t.mock.method(bridge, 'runNativeCommandSync', options => 실행({ ...options, binDir, pinsPath }));
}

// 임시 인덱스와 트리만 사용해 실제 커밋 이력과 무관하게 검사한다.
function 시험판(t, 파일들, 바탕파일 = {}) {
  const 저장소 = 임시(t);
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(저장소, 'none') };
  for (const key of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(key)) delete env[key];
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: 저장소, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  function 쓰기(파일) {
    for (const [경로, 글] of Object.entries(파일)) {
      fs.mkdirSync(path.dirname(path.join(저장소, 경로)), { recursive: true });
      fs.writeFileSync(path.join(저장소, 경로), 글 + '\n');
    }
    git('add', '-A');
    return git('write-tree');
  }
  const 바탕 = 쓰기(바탕파일);
  const 머리 = 쓰기(파일들);
  return (mode, 옵션 = {}) => 검사.범위검사({
    저장소, 바탕, 머리, 공개판: 바탕, 정책글, 범위메시지: false, 이미공개: false,
    미발표목록파일: path.join(저장소, '없는목록'), ...옵션, env: { ...env, ...옵션.env, SYNK_CORTEX_NATIVE: mode },
  });
}

async function 대조(실행, 옵션 = {}) {
  const 이전 = bridge.getNativeUsageStats();
  const 원본 = await 실행('off', 옵션);
  assert.deepEqual(bridge.getNativeUsageStats(), 이전);
  const 결과 = await 실행('require', 옵션);
  const 이후 = bridge.getNativeUsageStats();
  assert.ok(이후.native > 이전.native);
  assert.equal(이후.fallback, 이전.fallback);
  assert.deepEqual(결과, 원본);
  assert.equal(JSON.stringify(결과, null, 2), JSON.stringify(원본, null, 2));
  assert.equal(검사.요약글(결과), 검사.요약글(원본));
  assert.deepEqual(결과.걸림.map(검사.걸림글), 원본.걸림.map(검사.걸림글));
  return 결과;
}

const 규칙줄 = [
  `한글😃${몽골} 뒤 ${한국} ${주민} ${메일} ${특허}`,
  `법인 등록 번호 ${주민}`, `법인번호와 주민번호 ${주민}`, 주민.replace('-', '　–\t'),
  `a${주민}`, `${주민}_`, `x=${한국}`, `2.${한국}`, `${한국}-id`, `/${한국}`,
  합('+82 (0) 10　38', '47.2913'), 합('+976.8325.', '7149'), 합('011.384.', '2913'),
  '010-1234-5678', '010-0000-3456', '010-2222-3333', '+976 9911 2233', '050315-1234567',
  `© ${메일}`, `@author ${메일}`, `Contributors: ${메일}`, `공개허용 ${한국}`,
  합('support+desk@', 'gmail.com'), 합('Student+tag@', 'dept.ac.kr.'),
  합('What is ', 'claimed is'), 합('[청구항 ', '12]'), '** INTERNAL USE ONLY **',
  '| **학생_이름** | 보호자 연락처 |', '| ОВОГ НЭР | УТАСНЫ ДУГААР |',
  `${표시}${'가'.repeat(34)}🐳`, `${표시} 은빛 정원`, 'SuperBlueMoon A12', 'BLUE  MOON2026',
  '은빛정원 공개허용(발표 (본선) 완료)', '은빛정원 “공개허용: 승인됨”', '은빛정원 非공개허용: 승인됨',
  'A1 공개허용: 승인됨', '고래 🐳', 'ς σ', 'a.b*(c)', '발표완료', 'KMoon',
];
const 규칙파일 = {
  'docs/허용.md': `${메일} ${특허} 은빛정원 공개허용: 승인됨`,
  'docs/은빛정원.md': '설명', 'pass/예외.md': '은빛정원', '무시.pdf': 한국,
  '반.csv': '\uFEFF"이름","전화 번호","가,나"\n성명,생년월일', '표.tab': 'full-name\tparent contact',
  '예외.csv': '"이름,별칭",전화번호', '연락처.xlsx': 한국,
};

test('바이너리가 없어도 16줄 미만의 auto 사전필터는 모든 공개검사 규칙에서 off와 일치한다', async t => {
  const 빈곳 = 임시(t);
  const 발견 = new Set();
  const 묶음 = [규칙파일, { '단독.txt': [주민, 한국, 몽골, 메일, 특허, 표시, '은빛정원'].join('\n') }];
  for (let i = 0; i < 규칙줄.length; i += 12) 묶음.push({ 'docs/본문.md': 규칙줄.slice(i, i + 12).join('\n') });
  const 이전 = bridge.getNativeUsageStats();
  for (const 파일 of 묶음) {
    const 실행 = 시험판(t, 파일);
    // 공모작 목록이 있으면 모든 줄을 보내므로 목록 없는 경로도 따로 비교한다.
    for (const 목록 of [undefined, 미발표목록글]) {
      const 검사하기 = mode => 실행(mode, { 미발표목록글: 목록,
        env: { LOCALAPPDATA: 빈곳, SYNK_CORTEX_BIN_DIR: 빈곳 } });
      const 기준 = await 검사하기('off');
      assert.ok(기준.훑은.줄 > 0 && 기준.훑은.줄 < 16);
      assert.deepEqual(await 검사하기('auto'), 기준);
      for (const { 규칙 } of 기준.걸림) 발견.add(규칙);
      if (파일['단독.txt']) assert.equal(기준.걸림.filter(x => x.규칙 === '휴대폰').length, 2);
    }
  }
  assert.deepEqual(발견, new Set(Object.keys(검사.규칙설명)));
  assert.deepEqual(bridge.getNativeUsageStats(), 이전);
});

test('공개검사 배치가 줄, 파일, 메시지의 순서와 마스킹, 허용 집계를 보존한다', 설치시험, async t => {
  시험다리(t);
  const 실행 = 시험판(t, { 'docs/본문.md': 규칙줄.join('\n'), ...규칙파일 });
  const 메시지들 = [`${한국} ${메일}\n${주민}\n${특허} ${표시}\n은빛정원`];
  const 결과 = await 대조(실행, { 미발표목록글, 메시지들 });
  assert.deepEqual(new Set(결과.걸림.map(x => x.규칙)), new Set(Object.keys(검사.규칙설명)));
  assert.equal(결과.허용.예시, 5);
  assert.equal(결과.허용.목록, 4);
  assert.equal(결과.허용.표식, 3);
  assert.equal(결과.걸림.filter(x => x.규칙 === '명단표').length, 4);
  assert.equal(결과.걸림.filter(x => x.경로 === '커밋 메시지').length, 4);
  for (const 값 of [한국, 몽골, 주민, 메일, '은빛정원', 'Moon2026']) assert.ok(!JSON.stringify(결과).includes(값));
  // 공모작 목록이 없을 때만 사용하는 전송 전 단서 검사와 auto 임계치도 확인한다.
  const 기본 = await 대조(실행, { 메시지들 });
  const 횟수 = bridge.getNativeUsageStats().native;
  assert.deepEqual(await 실행('auto', { 메시지들 }), 기본);
  assert.equal(bridge.getNativeUsageStats().native, 횟수 + 1);
});

test('한 줄도 require로 검사하고 국내 번호와 메일의 이미 공개 키를 대조한다', 설치시험, async t => {
  시험다리(t);
  const 실행 = 시험판(t, { '값.md': 합('새 번호 +82-10-38', '47-2913 새 메일 KIM+new@', 'Gmail.com') },
    { '값.md': `이전 ${한국} ${메일}` });
  const 결과 = await 대조(실행, { 이미공개: true, 머리: null });
  assert.equal(결과.허용.이미공개, 2);
  assert.deepEqual(결과.걸림, []);
  const 이전 = bridge.getNativeUsageStats();
  await 실행('auto');
  assert.deepEqual(bridge.getNativeUsageStats(), 이전);
});

test('미설치, 실행 오류, 일부만 온 결과는 auto에서만 JS로 복구한다', async t => {
  const 실행 = 시험판(t, { '본문.txt': [한국, ...Array(15).fill('문장')].join('\n') });
  const 기준 = await 실행('off');
  const 빈곳 = 임시(t);
  const 불가 = mode => ({ env: { ...환경(mode), LOCALAPPDATA: 빈곳, SYNK_CORTEX_BIN_DIR: 빈곳 } });
  assert.deepEqual(await 실행('auto', 불가('auto')), 기준);
  await assert.rejects(실행('require', 불가('require')), /CORTEX_NATIVE_REQUIRED_UNAVAILABLE/);
  const 잘못 = t.mock.method(bridge, 'runNativeCommandSync', () => ({
    ok: true, meta: { engine: 'rust' }, result: { count: 0, hits: [], examples: 1 },
  }));
  assert.deepEqual(await 실행('auto'), 기준);
  await assert.rejects(실행('require'), /CORTEX_PUBLIC_SCAN_INVALID/);
  잘못.mock.mockImplementation(() => { throw new Error('CORTEX_NATIVE_TIMEOUT'); });
  assert.deepEqual(await 실행('auto'), 기준);
  await assert.rejects(실행('require'), /CORTEX_NATIVE_TIMEOUT/);
});

test('숫자와 식별자 경계, 메일 예외를 섞은 배치도 정규화 키까지 같다', 설치시험, async t => {
  시험다리(t);
  const 입력 = [];
  const 경계 = ['', '한', '🐳', 'a', '3', '_', '-', '-9', '=', '/', '#', '?', '&', '9.', '.', '　', '\u0085'];
  for (const 앞 of 경계) for (const 뒤 of 경계) {
    for (const 값 of [한국, 한국.replaceAll('-', ''), 몽골, 몽골.slice(1), 주민,
      합('+82(0)10.38', '47.2913'), 합('016　452', '　7356'), 합('+976 68', '35.7149')]) {
      입력.push(앞 + 값 + 뒤);
    }
  }
  for (const 머리 of ['', '©', 'Copyright', '(c) 2026', '@author', 'authors=', 'maintainer', 'contributors', '"author":', 'mycontributors']) {
    for (const 로컬 of ['...KiM+tag', 'no-reply', 'do-not-reply+tag', 'partnership', 'hello', '사람', 'K'.repeat(66)]) {
      for (const 도메인 of ['yahoo.co.jp', 'outlook.uk', 'x.hs.kr', 'a.k12.mn', 'x.edu', '학교.edu', 'mail.ru', 'company.test']) {
        입력.push(`${머리} ${로컬}@${도메인}.-`);
      }
    }
  }
  const 셈 = { 예시: 0 };
  const 기대 = 입력.flatMap((글, id) => 검사._시험.값찾기(글, 셈).map(x => ({
    id, rule: x.규칙, normalized: x.정규, masked: 검사._시험.가림(x.규칙, x.값), marked: false, contest: null,
  })));
  const frame = bridge.runNativeCommandSync({
    cmd: 'public-scan', env: 환경('require'), payload: { kind: 'commit', items: 입력 },
  });
  assert.equal(frame.meta.engine, 'rust');
  assert.equal(frame.meta.protocolVersion, 1);
  assert.equal(frame.ok, true);
  assert.deepEqual(frame.result, { count: 입력.length, examples: 셈.예시, hits: 기대 });
  const 실행 = 시험판(t, { '합성.txt': 입력.join('\n') });
  const 판정 = await 대조(실행);
  assert.equal(판정.걸림.length, 기대.length);
});
