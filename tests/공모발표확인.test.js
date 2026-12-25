'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 도구 = require('../tools/공모발표확인.js');

function 보관함만들기(items, md = '# 신청 준비 선정 현황\n\n| 대상 | 현재 기록 |\n|---|---|\n| 가 | 나 |\n') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '발표확인-'));
  fs.writeFileSync(path.join(dir, '신청현황.json'), JSON.stringify({ items, updated: '2026-12-17' }, null, 2));
  fs.writeFileSync(path.join(dir, '신청현황.md'), md);
  return dir;
}
const 읽기 = dir => JSON.parse(fs.readFileSync(path.join(dir, '신청현황.json'), 'utf8'));

test('발표일은 result.date, 발표 낱말 든 next_event, 글 순서로 읽는다', () => {
  assert.equal(도구.발표일({ result: { date: '2026-12-18' } }), '2026-12-18');
  assert.equal(도구.발표일({ next_event: { date: '2026-12-14', text: '본선 진출작 발표' } }), '2026-12-14');
  assert.equal(도구.발표일({ next_event: { date: '2026-12-07', text: '공개투표 시작' } }), null);
  assert.equal(도구.발표일({ date: '2026-10-29', result: { text: '12월 초' } }), '2026-12-10');
  assert.equal(도구.발표일({ date: '2026-11-30', result: { text: '12월 중 결과 발표 예정' } }), '2026-12-20');
  assert.equal(도구.발표일({ date: '2026-11-08', result: { text: '11월 중 개별 연락 · 시상 11-27' } }), '2026-11-20');
  assert.equal(도구.발표일({ date: '2026-11-20', result: { text: '2027년 1월 발표' } }), null);
  assert.equal(도구.발표일({ date: '2026-11-29', next: '접수 11월 29일. 결과 발표 12월 24일 14시, 시상식 12월 28일' }), '2026-12-24');
  assert.equal(도구.발표일({ date: '2026-11-29', next: '시상식 12월 28일만 적힘' }), null);
});

test('해를 넘기는 발표는 다음 해로 읽는다', () => {
  assert.equal(도구.발표일({ date: '2026-12-02', result: { text: '1월 9일 발표' } }), '2027-01-09');
});

test('볼 줄: 발표 뒤 21일 안의 결과 기다림, 정한 확인일, 밀린 줄 셋까지', () => {
  const items = [
    { id: 'a', name: '가', stage: '결과 기다림', result: { date: '2026-12-18' } },
    { id: 'b', name: '나', stage: '결과 기다림', result: { date: '2026-12-25' } },
    { id: 'c', name: '다', stage: '선정', 발표확인: { 다음: '2026-12-19', 볼것: '계약 서류' } },
    { id: 'd', name: '라', stage: '선정', 발표확인: { 다음: '2026-12-21' } },
    { id: 'e', name: '마', stage: '안 됨', result: { date: '2026-12-01' } },
    { id: 'f', name: '바', stage: '결과 기다림', result: { date: '2026-12-10' }, 발표확인: { 마지막: '2026-12-18', 다음: '2026-12-20' } },
    ...['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'].map((d, i) => ({ id: `old${i}`, name: `옛${i}`, stage: '결과 기다림', result: { date: d } })),
    { id: 'g', name: '사', stage: '결과 기다림', result: { text: '추후 공지' } },
    { id: 'h', name: '아', stage: '결과 기다림', result: { date: '2026-12-15' }, 발표확인: { 끝: true } },
  ];
  const r = 도구.볼것({ items }, '2026-12-19');
  assert.deepEqual(r.볼.map(x => x.id), ['c', 'a', 'old3', 'old2', 'old1']);
  assert.deepEqual(r.밀린, ['old3', 'old2', 'old1']);
  assert.equal(r.밀린남음, 1);
  assert.equal(r.날짜모름, 1);
  assert.equal(r.볼[0].볼것, '계약 서류');
});

test('한 회차는 여덟 줄까지, 가까운 발표부터 보고 나머지는 다음 날로 넘긴다', () => {
  const items = Array.from({ length: 11 }, (_, i) => ({ id: `n${i}`, name: `새${i}`, stage: '결과 기다림', result: { date: `2026-12-${String(5 + i).padStart(2, '0')}` } }));
  items.push({ id: 'old', name: '옛', stage: '결과 기다림', result: { date: '2026-10-01' } });
  const r = 도구.볼것({ items }, '2026-12-19');
  assert.equal(r.볼.length, 도구.하루한도);
  assert.equal(r.볼[0].id, 'n10');
  assert.equal(r.다음날로, 3);
  assert.deepEqual(r.밀린, []);
  assert.equal(r.밀린남음, 1);
});

test('결과 글에 접수 날짜가 섞여도 발표 낱말 곁의 날짜를 읽는다', () => {
  assert.equal(도구.발표일({ date: '2026-11-30', result: { text: '12월 중 결과 발표 예정. 사무국이 11월 30일 14:58 접수 완료를 회신했다.' } }), '2026-12-20');
});

test('다섯 이름 밖의 단계라도 낸 공모면 발표를 확인하고, 기록할 때 이름을 바로잡는다', () => {
  const items = [
    { id: '낸것', name: '춘천', stage: '제출 완료', state: '이메일 제출 완료', date: '2026-12-03', next: '12-10 18:00 접수 마감, 12-17 수상작 개별 통보.' },
    { id: '빈칸', name: '빈 단계', state: '접수 완료(11-30 회신)', result: { date: '2026-12-16' } },
    { id: '아직안냄', name: '안 낸 공모', stage: '제출 준비', state: '신청서 쓰는 중', result: { date: '2026-12-16' } },
    { id: '접음', name: '접은 공모', stage: '접음', state: '제출 완료 뒤 접음', result: { date: '2026-12-16' } },
  ];
  const r = 도구.볼것({ items }, '2026-12-25');
  assert.deepEqual(r.볼.map(x => x.id), ['낸것', '빈칸']);
  assert.match(r.볼[0].볼것, /수상 명단/);
  const dir = 보관함만들기(items);
  도구.기록하기({ 보관함: dir, 기록: { 줄: [{ id: '낸것', 결과: '아직', 글: '통보도 명단도 없다' }] }, 오늘날: '2026-12-25', 알림: false });
  const o = 읽기(dir).items[0];
  assert.equal(o.stage, '결과 기다림');
  assert.equal(o.발표확인.다음, '2026-12-28');
  도구.기록하기({ 보관함: dir, 기록: { 줄: [{ id: '낸것', 결과: '아직' }] }, 오늘날: '2027-01-08', 알림: false });
  assert.equal(읽기(dir).items[0].stage, '안 됨');
});

test('L0: 볼 줄이 없으면 끝 코드 0 완결, 있으면 4 에스컬레이션', () => {
  const 빈 = 보관함만들기([{ id: 'x', name: '엑스', stage: '결과 기다림', result: { date: '2026-12-30' } }]);
  const a = 도구.실행(['--작업', 'synk-contest-result-watch', '--저장소', '.', '--json', '--보관함', 빈, '--지금', '2026-12-19']);
  assert.equal(a.code, 0);
  assert.equal(a.out.판정, 'l0_completed');
  assert.equal(a.out.완결, true);
  const b = 도구.실행(['--작업', 'synk-contest-result-watch', '--저장소', '.', '--json', '--보관함', 빈, '--지금', '2026-12-30']);
  assert.equal(b.code, 4);
  assert.equal(b.out.판정, 'escalate');
  assert.deepEqual(b.out.볼, ['x']);
});

test('기록: 선정은 무음 알림 한 번, 안 됨은 알림 없이 닫고 md 기록 절에 적는다', () => {
  const dir = 보관함만들기([
    { id: 'a', name: '가 공모', stage: '결과 기다림', result: { date: '2026-12-18' } },
    { id: 'b', name: '나 공모', stage: '결과 기다림', result: { date: '2026-12-16' } },
  ]);
  const tg = fs.mkdtempSync(path.join(os.tmpdir(), '발표확인tg-'));
  const 기록 = { 줄: [
    { id: 'a', 결과: '선정', 글: '우수상, 계좌와 동의서 12-23까지', 근거: 'https://example.test/a', 다음: '2026-12-22' },
    { id: 'b', 결과: '안 됨', 글: '수상 명단에 없음', 근거: 'https://example.test/b' },
  ] };
  const r = 도구.기록하기({ 보관함: dir, 기록, 오늘날: '2026-12-19', 환경: { SYNK_TG_DRYRUN_DIR: tg } });
  assert.equal(r.적음, 2);
  assert.equal(r.알림.ok, true);
  const j = 읽기(dir);
  const a = j.items.find(x => x.id === 'a');
  const b = j.items.find(x => x.id === 'b');
  assert.equal(a.stage, '선정');
  assert.equal(a.발표확인.다음, '2026-12-22');
  assert.equal(b.stage, '안 됨');
  assert.equal(b.발표확인.끝, true);
  const 보낸 = fs.readdirSync(tg);
  assert.equal(보낸.length, 1);
  const 글 = fs.readFileSync(path.join(tg, 보낸[0]), 'utf8');
  assert.match(글, /가 공모: 선정/);
  assert.doesNotMatch(글, /나 공모/);
  const md = fs.readFileSync(path.join(dir, '신청현황.md'), 'utf8');
  assert.match(md, /## 매일 발표 확인 기록/);
  assert.match(md, /- 2026-12-19 · 가 공모 · \*\*선정\*\*/);
  assert.match(md, /\| 가 \| 나 \|/, '표는 그대로 둔다');
  // 같은 결과를 다시 적으면 알림을 다시 보내지 않고, 기록 줄은 위에 쌓인다
  도구.기록하기({ 보관함: dir, 기록: { 줄: [{ id: 'a', 결과: '선정', 글: '우수상, 계좌와 동의서 12-23까지', 다음: '2026-12-22' }] }, 오늘날: '2026-12-22', 환경: { SYNK_TG_DRYRUN_DIR: tg } });
  assert.equal(fs.readdirSync(tg).length, 1);
  const md2 = fs.readFileSync(path.join(dir, '신청현황.md'), 'utf8');
  assert.ok(md2.indexOf('- 2026-12-22 · 가 공모') < md2.indexOf('- 2026-12-19 · 가 공모'));
  assert.equal((md2.match(/## 매일 발표 확인 기록/g) || []).length, 1);
});

test('기록: 아직은 다음 확인일을 정하고, 발표 뒤 21일이 지나면 통보 없음으로 닫는다', () => {
  const dir = 보관함만들기([
    { id: 'a', name: '가', stage: '결과 기다림', result: { date: '2026-12-18' } },
    { id: 'b', name: '나', stage: '결과 기다림', result: { date: '2026-12-10' } },
    { id: 'c', name: '다', stage: '결과 기다림', result: { date: '2026-11-20' } },
    { id: 'd', name: '라', stage: '선정', 발표확인: { 다음: '2026-12-19' } },
    { id: 'e', name: '마', stage: '선정', 발표확인: { 다음: '2026-12-19', 간격: 7 } },
  ]);
  도구.기록하기({ 보관함: dir, 알림: false, 오늘날: '2026-12-19', 기록: { 줄: [
    { id: 'a', 결과: '아직', 글: '메일 없음' },
    { id: 'b', 결과: '아직' },
    { id: 'c', 결과: '아직', 글: '메일과 게시판 모두 없음' },
    { id: 'd', 결과: '아직' },
    { id: 'e', 결과: '아직' },
  ] } });
  const j = 읽기(dir);
  const by = id => j.items.find(x => x.id === id);
  assert.equal(by('a').발표확인.다음, '2026-12-20');
  assert.equal(by('b').발표확인.다음, '2026-12-22');
  assert.equal(by('c').stage, '안 됨');
  assert.match(by('c').result.text, /통보도 공개 명단도 없어 닫았다/);
  assert.equal(by('d').stage, '선정');
  assert.equal(by('d').발표확인.다음, '2026-12-20');
  assert.equal(by('e').발표확인.다음, '2026-12-26', '간격이 있으면 그 날수 뒤에 다시 본다');
  const md = fs.readFileSync(path.join(dir, '신청현황.md'), 'utf8');
  assert.match(md, /다 · \*\*안 됨\(통보 없음\)\*\*/);
  assert.doesNotMatch(md, /· 가 · /, '아직인 줄은 md에 적지 않는다');
});

test('기록: 서류 요구는 단계를 두고 다음 날 다시 보며 알린다, 끝은 확인을 마친다', () => {
  const dir = 보관함만들기([{ id: 'c', name: 'CTS', stage: '선정', 발표확인: { 다음: '2026-12-19' } }]);
  const tg = fs.mkdtempSync(path.join(os.tmpdir(), '발표확인tg-'));
  도구.기록하기({ 보관함: dir, 오늘날: '2026-12-19', 환경: { SYNK_TG_DRYRUN_DIR: tg }, 기록: { 줄: [{ id: 'c', 결과: '서류 요구', 글: '계약 서류와 계좌, 12-21 계약식' }] } });
  let c = 읽기(dir).items[0];
  assert.equal(c.stage, '선정');
  assert.equal(c.발표확인.다음, '2026-12-20');
  assert.equal(fs.readdirSync(tg).length, 1);
  도구.기록하기({ 보관함: dir, 오늘날: '2026-12-21', 환경: { SYNK_TG_DRYRUN_DIR: tg }, 기록: { 줄: [{ id: 'c', 결과: '끝', 글: '계약을 마쳤다' }] } });
  c = 읽기(dir).items[0];
  assert.equal(c.발표확인.끝, true);
  assert.equal(c.next, '계약을 마쳤다');
  assert.equal(도구.볼것(읽기(dir), '2026-12-22').볼.length, 0);
});

test('기록: 장부에 없는 id나 모르는 결과는 끝 코드 1과 오류로 알린다', () => {
  const dir = 보관함만들기([{ id: 'a', name: '가', stage: '결과 기다림', result: { date: '2026-12-18' } }]);
  const 파일 = path.join(dir, '결과.json');
  fs.writeFileSync(파일, JSON.stringify({ 줄: [{ id: 'zz', 결과: '안 됨' }] }));
  const r = 도구.실행(['--기록', 파일, '--보관함', dir, '--지금', '2026-12-19', '--알림없이']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.out.없음, ['zz']);
  fs.writeFileSync(파일, JSON.stringify({ 줄: [{ id: 'a', 결과: '몰라' }] }));
  assert.throws(() => 도구.실행(['--기록', 파일, '--보관함', dir, '--지금', '2026-12-19']), /기록 줄 형식/);
});

test('텔레그램을 못 보내면 끝 코드 1이고 다음 회차가 다시 보내도록 알린것 표시를 남기지 않는다', () => {
  const dir = 보관함만들기([{ id: 'a', name: '가', stage: '결과 기다림', result: { date: '2026-12-18' } }]);
  const r = 도구.기록하기({ 보관함: dir, 오늘날: '2026-12-19', 환경: { SYNK_TELEGRAM_ENV: path.join(dir, '없는.env') }, 기록: { 줄: [{ id: 'a', 결과: '선정', 글: '대상' }] } });
  assert.equal(r.알림.ok, false);
  assert.equal(읽기(dir).items[0].발표확인.알린것, undefined);
});
