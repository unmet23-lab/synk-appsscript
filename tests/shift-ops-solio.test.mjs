import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main } from '../tools/shift-ops/cli.mjs';
import { solioBrief } from '../tools/shift-ops/lib/solio.mjs';

const run = (...opts) => main(['solio', ...opts], () => {});

test('기본 비교표는 구독과 구축 선택지를 모두 표시하고 청구하지 않는다', () => {
  const { markdown, name } = run();
  assert.equal(name, '솔리오_비교.md');
  for (const price of ['| 0원 |', '19,900원', '99,000원', '별도 견적', '490,000원', '1,490,000원', '3,000,000원부터']) {
    assert.ok(markdown.includes(price), price);
  }
  assert.doesNotMatch(markdown, /(?<![\d,])(29,000|79,000|199,000)원/);
  assert.match(markdown, /크레딧은 짓는 중이라 아직 팔지 않습니다/);
  assert.match(markdown, /내부 검토용/);
  assert.match(markdown, /무료 미리보기/);
  assert.match(markdown, /개발판.*일반 설치판/);
  assert.match(markdown, /자동 갱신은 발생하지 않습니다/);
  assert.doesNotMatch(markdown, /합계/);
});

test('구축과 구독이 서로 딸려오지 않으며 무료와 미선택을 구별한다', () => {
  const one = run('--setup', 'starter').markdown;
  assert.match(one, /월 이용료는 선택하지 않음/);
  assert.doesNotMatch(one, /합계/);
  assert.match(run('--plan', 'free').markdown, /월 이용료는 0원/);
  assert.match(run('--plan', 'basic').markdown, /구축비는 선택하지 않음/);
  assert.doesNotMatch(run('--plan', 'ultra').markdown, /구축 범위/);
});

// 손님이 보는 https://synk.im/shift/solio/ 의 「유료 맞춤 설정」 네 가지와 같은 말이다. 화면이 바뀌면 여기와 상담표를 함께 고친다.
test('49만 원은 소개 화면의 네 가지를 그대로 약속하고 사업계획서나 공고 대조를 드린다고 하지 않는다', () => {
  const brief = run('--setup', 'starter').markdown;
  for (const promise of ['담당자와 Windows PC 1대에서 주문 업무 하나를', '가격표, 재료와 원가, 가게 기준을 함께 입력', '첫 연습 주문으로 답장 초안과 견적, 일정을 확인',
    '둘째 연습 주문은 사장님이 직접 실행', 'Windows PC 1대 설정과 한 장 안내', '세금과 총액, 지원 기간, 작업 범위는 시작 전에 서면으로']) assert.ok(brief.includes(promise), promise);
  const row = run().markdown.split('\n').find((line) => line.includes('| 490,000원 |'));
  assert.match(row, /^\| 주문 업무 맞춤 설정 \|/);
  for (const text of [brief, row]) assert.doesNotMatch(text, /사업계획서|공고|AI 업무 환경 세팅/);
});

test('첫 달의 두 금액, 하한, 협의형을 12가지 조합에서 구분한다', () => {
  const monthly = { free: 0, basic: 19900, ultra: 99000, enterprise: null };
  for (const [plan, price] of Object.entries(monthly)) {
    for (const [setup, fee] of Object.entries({ starter: 490000, marketing: 1490000, company: 3000000 })) {
      const { markdown } = solioBrief({ plan, setup });
      if (price === null) {
        assert.match(markdown, /월 이용료는 별도 견적/);
        assert.doesNotMatch(markdown, /합계는 [\d,]+원/);
      } else {
        const total = (fee + price).toLocaleString('ko-KR') + '원' + (setup === 'company' ? '부터' : '');
        assert.ok(markdown.includes('합계는 ' + total + '\n'), plan + '/' + setup);
      }
      assert.match(markdown, /인수 시험/);
    }
  }
});

test('설치일이 없으면 임의의 날짜를 넣지 않고 7일과 30일 뒤를 달력 기준으로 계산한다', () => {
  assert.doesNotMatch(run('--setup', 'company').markdown, /\d{4}-\d\d-\d\d/);
  const brief = run('--plan', 'basic', '--setup', 'starter', '--date', '2026-12-14');
  assert.equal(brief.name, '솔리오_basic_starter_2026-12-14.md');
  assert.match(brief.markdown, /7일 후 \(2026-12-21\)/);
  assert.match(brief.markdown, /30일 후 \(2027-01-13\)/);
  assert.match(run('--setup', 'marketing', '--date', '2028-02-22').markdown, /2028-02-29/);
});

test('다른 명령 옵션, 중복 입력, 잘못된 상품과 날짜는 거절한다', () => {
  for (const args of [
    ['--plan', 'none'], ['--setup', 'free'], ['--plan', 'ultra', '--plan', 'basic'], ['--plan', 'personal'], ['--plan', 'team'],
    ['--setup', 'constructor'], ['--rate', '1'], ['--org', '가상'], ['--date', '2026-12-14'],
    ['--plan', 'free', '--date', '2026-02-29'], ['--plan', 'free', '--date', '9999-12-31'],
    ['--setup', ''], ['--plan'], ['--force'],
  ]) assert.throws(() => run(...args), Error, args.join(' '));
});

test('선택한 폴더에 상담표만 만들고 같은 이름의 기록을 보존한다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-solio-brief-'));
  try {
    const args = ['--out', dir, '--setup', 'marketing'];
    const result = run(...args);
    assert.deepEqual(fs.readdirSync(dir), [result.name]);
    assert.equal(fs.readFileSync(result.file, 'utf8'), result.markdown);
    fs.appendFileSync(result.file, '확인 완료');
    assert.throws(() => run(...args), /같은 상담표/);
    assert.match(fs.readFileSync(result.file, 'utf8'), /확인 완료$/);
  } finally {
    // 중간에 단언이 실패해도 정리 오류가 원래 실패를 가리지 않게 한다.
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  }
});
