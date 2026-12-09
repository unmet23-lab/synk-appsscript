'use strict';
// 탈락 컷 보관(tools/탈락컷보관.js) — 자체작 등록, 의뢰작 공개 동의 거부·허용, 중복 방지, 목록·필터, 사용표시.
// 그리고 전후 비교 연출 노트 조립기(조립.mjs)의 --점검(실물 경로 · 행동 하나 규칙 · ffmpeg 필터 그래프).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const TOOL = path.join(ROOT, 'tools', '탈락컷보관.js');
const SERIES = path.join(ROOT, 'docs', '마케팅', 'PULSE_전후비교연출노트_20261207');
const lib = require(TOOL);

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '탈락컷-'));
  fs.mkdirSync(path.join(dir, 'cuts'));
  for (const f of ['a-before.png', 'a-after.png', 'b-before.png', 'b-after.png']) fs.writeFileSync(path.join(dir, 'cuts', f), 'x');
  const bank = path.join(dir, '소재은행.json');
  const cli = (...args) => spawnSync(process.execPath, [TOOL, ...args, '--은행', bank, '--기준', dir], { encoding: 'utf8' });
  const read = () => JSON.parse(fs.readFileSync(bank, 'utf8'));
  return { dir, bank, cli, read };
}

const 자체 = ['추가', '--편', '하린 커피', '--이전', 'cuts/a-before.png', '--이후', 'cuts/a-after.png', '--결함', '시선', '--연출메모', '시선을 잔으로 내렸다', '--자체작'];

test('자체작은 공개 동의 없이 등록되고 스키마대로 저장된다', () => {
  const s = sandbox();
  const r = s.cli(...자체);
  assert.equal(r.status, 0, r.stderr);
  const bank = s.read();
  assert.equal(bank.형식, lib.FORMAT);
  assert.equal(bank.항목.length, 1);
  const x = bank.항목[0];
  assert.match(x.id, /^C[0-9a-f]{8}$/);
  assert.equal(x.id, lib.makeId('하린 커피', 'cuts/a-before.png', 'cuts/a-after.png'));
  assert.equal(x.출처, '자체작');
  assert.equal(x.공개동의, null);
  assert.equal(x.목적, 'pulse');
  assert.equal(x.쇼츠, null);
  assert.match(x.등록일, /^\d{4}-\d{2}-\d{2}$/);
});

test('고객 의뢰작은 공개 동의 근거가 없으면 종료 1로 거부하고 은행을 만들지 않는다', () => {
  const s = sandbox();
  const r = s.cli('추가', '--편', '고객 A', '--이전', 'cuts/b-before.png', '--이후', 'cuts/b-after.png', '--결함', '손', '--연출메모', '손가락을 정리했다');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /공개동의/);
  assert.equal(fs.existsSync(s.bank), false);
  const blank = s.cli('추가', '--편', '고객 A', '--이전', 'cuts/b-before.png', '--이후', 'cuts/b-after.png', '--결함', '손', '--연출메모', '손가락을 정리했다', '--공개동의', '   ');
  assert.equal(blank.status, 1);
});

test('공개 동의 근거가 있는 의뢰작은 등록되고 근거가 남는다', () => {
  const s = sandbox();
  const r = s.cli('추가', '--편', '고객 A', '--이전', 'cuts/b-before.png', '--이후', 'cuts/b-after.png', '--결함', '로고', '--연출메모', '로고를 원본으로 합성했다', '--공개동의', '2026-12-07 크몽 메시지 「전후 공개 괜찮아요」', '--목적', 'manual');
  assert.equal(r.status, 0, r.stderr);
  const x = s.read().항목[0];
  assert.equal(x.출처, '의뢰작');
  assert.equal(x.공개동의, '2026-12-07 크몽 메시지 「전후 공개 괜찮아요」');
  assert.equal(x.목적, 'manual');
});

test('같은 편 · 이전 · 이후 쌍은 두 번 등록되지 않는다(경로 표기가 달라도)', () => {
  const s = sandbox();
  assert.equal(s.cli(...자체).status, 0);
  const again = s.cli(...자체);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /이미 등록된 쌍/);
  const dotted = s.cli('추가', '--편', '하린 커피', '--이전', './cuts/a-before.png', '--이후', 'cuts\\a-after.png', '--결함', '시선', '--연출메모', '다시', '--자체작');
  assert.equal(dotted.status, 1);
  assert.equal(s.read().항목.length, 1);
});

test('잘못된 입력을 거부한다 — 없는 파일, 같은 파일, 모르는 결함, 기준 밖 경로, 절대 경로, 동의와 자체작 동시', () => {
  const s = sandbox();
  const base = ['추가', '--편', 'x', '--결함', '빛', '--연출메모', 'm', '--자체작'];
  assert.equal(s.cli(...base, '--이전', 'cuts/none.png', '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(s.cli(...base, '--이전', 'cuts/a-after.png', '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(s.cli('추가', '--편', 'x', '--결함', '발', '--연출메모', 'm', '--자체작', '--이전', 'cuts/a-before.png', '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(s.cli(...base, '--이전', '../a.png', '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(s.cli(...base, '--이전', path.join(s.dir, 'cuts', 'a-before.png'), '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(s.cli('추가', '--편', 'x', '--결함', '빛', '--연출메모', 'm', '--자체작', '--공개동의', '근거', '--이전', 'cuts/a-before.png', '--이후', 'cuts/a-after.png').status, 1);
  assert.equal(fs.existsSync(s.bank), false);
  // 경로 확인 생략(시험 전용)이면 없는 파일도 등록된다
  assert.equal(s.cli(...base, '--이전', 'cuts/none.png', '--이후', 'cuts/none2.png', '--경로확인생략').status, 0);
});

test('목록은 결함 종류와 미사용으로 거르고, 사용표시가 미사용에서 뺀다', () => {
  const s = sandbox();
  assert.equal(s.cli(...자체).status, 0);
  assert.equal(s.cli('추가', '--편', '런웨이', '--이전', 'cuts/b-before.png', '--이후', 'cuts/b-after.png', '--결함', '비율', '--연출메모', '비율을 맞췄다', '--자체작').status, 0);
  const all = s.cli('목록');
  assert.equal(all.status, 0);
  assert.match(all.stdout, /모두 2쌍/);
  const ratio = JSON.parse(s.cli('목록', '--결함', '비율', '--json').stdout);
  assert.deepEqual(ratio.map((x) => x.편), ['런웨이']);
  assert.equal(s.cli('목록', '--결함', '발').status, 1);

  const id = ratio[0].id;
  const mark = s.cli('사용표시', '--id', id, '--쇼츠', 'ep02_런웨이');
  assert.equal(mark.status, 0, mark.stderr);
  assert.equal(s.cli('사용표시', '--id', id, '--쇼츠', 'ep02_런웨이').status, 0, '같은 편으로 다시 표시는 그대로 통과');
  assert.equal(s.cli('사용표시', '--id', id, '--쇼츠', 'ep09_다른편').status, 1, '다른 편으로 덮어쓰지 않는다');
  assert.equal(s.cli('사용표시', '--id', 'Cdeadbeef', '--쇼츠', 'x').status, 1);
  const unused = JSON.parse(s.cli('목록', '--미사용', '--json').stdout);
  assert.deepEqual(unused.map((x) => x.편), ['하린 커피']);
  const used = s.read().항목.find((x) => x.id === id);
  assert.equal(used.쇼츠, 'ep02_런웨이');
  assert.match(used.사용일, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(s.cli('목록').stdout, /사용함 → ep02_런웨이/);
});

test('저장소의 소재 은행은 형식이 맞고 소재마다 실물 파일이 있다', () => {
  assert.ok(fs.existsSync(lib.DEFAULT_BANK));
  const bank = lib.readBank(lib.DEFAULT_BANK);
  for (const x of bank.항목) {
    assert.equal(x.id, lib.makeId(x.편, x.이전, x.이후));
    assert.ok(lib.DEFECTS.includes(x.결함));
    assert.ok(x.출처 === '자체작' || String(x.공개동의 || '').trim(), `${x.id} 동의 근거`);
    for (const k of ['이전', '이후']) {
      assert.ok(typeof x[k] === 'string' && !path.isAbsolute(x[k]) && !x[k].startsWith('..'), `${x.id} ${k} 상대 경로`);
      assert.ok(fs.existsSync(path.join(ROOT, x[k])), `${x.id} ${k}: ${x[k]}`);
    }
  }
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const ASSEMBLE = path.join(SERIES, '조립.mjs');

// 조립 규칙은 저장소의 실제 편에 기대지 않고 여기서 만든 그림 두 장과 은행으로 본다(실제 편의 소재는 지워질 수 있다).
function 조립판() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '조립-'));
  for (const [f, color] of [['before.png', 'gray'], ['after.png', 'white']]) {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=320x200`, '-frames:v', '1', path.join(dir, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
  const bank = path.join(dir, '소재은행.json');
  fs.writeFileSync(bank, JSON.stringify({ 형식: 'synk-탈락컷-소재은행/v1', 항목: [{ id: 'Ctest0001', 이전: path.join(dir, 'before.png'), 이후: path.join(dir, 'after.png'), 출처: '자체작', 공개동의: null }] }));
  const base = {
    항목: 'Ctest0001', 길이: 20, 짜임: '위아래',
    구간: [
      { 부터: 0, 까지: 3, 장면: '훅', 자막: ['이 광고', '뭐가 어색할까요?'] },
      { 부터: 3, 까지: 12, 장면: '비교', 자막: ['거품은 걷고', '시선은 그대로'] },
      { 부터: 12, 까지: 17, 장면: '완성', 자막: ['어색함이 사라지면', '제품이 먼저 보여요'] },
      { 부터: 17, 까지: 20, 장면: '행동', 자막: ['내 제품 광고 60초 무료 진단', 'synk.im/studio/fit/'] },
    ],
    행동: { 문구: '내 제품 광고 60초 무료 진단', 주소: 'synk.im/studio/fit/' },
  };
  const check = (name, cfg) => {
    const ep = path.join(dir, name);
    fs.mkdirSync(ep, { recursive: true });
    fs.writeFileSync(path.join(ep, '조립.json'), JSON.stringify(cfg));
    fs.writeFileSync(path.join(ep, '기획과대본.md'), `행동: ${cfg.행동.주소}\n`);
    return spawnSync(process.execPath, [ASSEMBLE, '--점검', '--은행', bank, '--설정', path.join(ep, '조립.json')], { cwd: ROOT, encoding: 'utf8', timeout: 240000 });
  };
  return { dir, base, check };
}

test('조립.mjs --점검 — 홀수 · 짝수 편의 실물 경로 · 행동 하나 규칙 · ffmpeg 필터 그래프가 통과하고, 저장소의 편도 모두 통과한다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, (t) => {
  const { dir, base, check } = 조립판();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const odd = check('ep01_홀수', base);
  assert.equal(odd.status, 0, odd.stderr);
  assert.match(odd.stdout, /ep01_홀수 .*synk\.im\/studio\/fit\/.*필터 그래프 통과/);
  const evenCfg = structuredClone(base);
  evenCfg.행동 = { 문구: '매주 실측 판결 AI 매뉴얼 사전예약', 주소: 'synk.im/ai/manual/' };
  evenCfg.구간[3].자막 = [evenCfg.행동.문구, evenCfg.행동.주소];
  const even = check('ep02_짝수', evenCfg);
  assert.equal(even.status, 0, even.stderr);
  assert.match(even.stdout, /ep02_짝수 .*synk\.im\/ai\/manual\/.*필터 그래프 통과/);
  const gone = structuredClone(base);
  fs.renameSync(path.join(dir, 'after.png'), path.join(dir, 'moved.png'));
  const lost = check('ep03_그림없음', gone);
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /이후 파일이 없음/);
  const 편 = fs.readdirSync(SERIES).filter((f) => /^ep\d+_/.test(f));
  if (편.length) {
    const r = spawnSync(process.execPath, [ASSEMBLE, '--점검'], { cwd: ROOT, encoding: 'utf8', timeout: 240000 });
    assert.equal(r.status, 0, r.stderr);
  }
});

test('조립.mjs --점검 — 행동이 둘이거나 편 번호와 주소가 어긋나거나 도구 이름이 있으면 실패한다', { skip: !hasFfmpeg && 'ffmpeg 없음' }, (t) => {
  const { dir, base, check } = 조립판();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const twoCta = structuredClone(base);
  twoCta.구간[2].자막 = ['어색함이 사라지면', 'synk.im/studio/fit/'];
  const r1 = check('ep01_두행동', twoCta);
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /12초 구간에도/);

  const r2 = check('ep04_짝수인데진단', structuredClone(base));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /짝수 편의 행동 주소는 synk\.im\/ai\/manual\//);

  const tool = structuredClone(base);
  tool.구간[1].자막 = ['미드저니로 다시', '만들었어요'];
  const r3 = check('ep03_도구이름', tool);
  assert.equal(r3.status, 1);
  assert.match(r3.stderr, /도구 · 모델 이름/);

  const wipe = structuredClone(base);
  wipe.짜임 = '좌우';
  const r4 = check('ep05_좌우와이프', wipe);
  assert.equal(r4.status, 0, r4.stderr);
});
