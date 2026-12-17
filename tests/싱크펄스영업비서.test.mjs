import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { 분류, 준비, 검토표시 } from '../tools/문의답장/싱크펄스.mjs';

const 문장 = { 시작: '제품을 쓰기 전과 후의 분위기를 한 컷씩 대비해 보면 어떨까요?', 마무리: '가장 강조하고 싶은 장점이 있을까요?' };
const 가상 = async () => ({ text: JSON.stringify(문장) });

test('광고 가격과 수정 횟수에 내부 후속 가격을 섞지 않는다', async () => {
  for (const [규격, 금액, 기간, 횟수] of [['15초', 290000, 10, 2], ['30초', 590000, 14, 3], ['60초', 1290000, 21, 3], ['시리즈', 1290000, 21, 3]]) {
    const 카드 = await 준비(['크몽', 규격, '가격', '기간', '수정', '화장품', '릴스'], async opts => {
      assert.doesNotMatch(opts.prompt, /internalPrice|390,000|890,000|1,990,000|854445/);
      assert.match(opts.prompt, /화장품, 릴스/);
      return 가상();
    });
    assert.equal(카드.표준.가격, 금액);
    assert.ok(카드.초안.includes(금액.toLocaleString('ko-KR') + '원'));
    assert.ok(카드.초안.includes('주말과 공휴일을 포함해 ' + 기간 + '일'));
    assert.ok(카드.초안.includes('수정은 ' + 횟수 + '회'));
    assert.equal(카드.추천, 'RIVET 데뷔 필름');
    assert.equal(카드.순서, '답장 대기');
  }
});

test('요청서와 채팅을 구분하고 비표준 의뢰에 금액을 붙이지 않는다', async () => {
  let 호출수 = 0;
  const 제안 = await 준비(['숨고요청', '미정', '유튜브', 'SNS', '브랜딩'], () => { 호출수++; });
  assert.equal(호출수, 0);
  assert.equal(제안.순서, '목록 확인');
  assert.match(제안.확인[0], /캐시/);
  assert.equal(제안.초안, null);
  assert.equal(제안.추천, null);
  assert.equal(분류(['숨고', '30초', '계약']).순서, '우선 확인');
  for (const 조건 of ['직접촬영', '옥외', '방송', '전속', '애니메이션', '프러포즈', '할인']) {
    const 건 = await 준비(['크몽', '60초', '일정제시', '가격', 조건], 가상);
    assert.equal(건.표준, null);
    assert.doesNotMatch(건.초안, /1,290,000|21일/);
    assert.match(건.확인.join(' '), /희망일/);
  }
});

test('홈페이지와 숨고에 크몽 조건을 붙이지 않고 후속 문의의 다음 단계를 구별한다', async () => {
  for (const 경로 of ['홈페이지', '숨고']) {
    const 문의 = await 준비([경로, '15초', '가격', '수정', '기간'], 가상);
    assert.equal(문의.단계, '견적 협의');
    assert.equal(문의.표준, null);
    assert.doesNotMatch(문의.초안, /290,000|10일|2회/);
    assert.match(문의.확인.join(' '), /해당 채널/);
  }
  assert.equal(분류(['홈페이지', '미정', '제품']).단계, '의뢰 범위');
  const 후속 = 분류(['홈페이지', '30초', '후속', '계약']);
  assert.equal(후속.단계, '계약 준비');
  assert.match(후속.다음, /금액/);
  assert.equal(분류(['크몽', '미정', '계약', '권리']).단계, '직접 검토');
  assert.equal(분류(['숨고요청', '30초', '계약']).단계, '목록 확인');
});

test('모델에는 정해진 분류만 보내고 민감한 문의는 직접 확인한다', async () => {
  let 호출수 = 0;
  const 호출 = () => { 호출수++; return 문장; };
  for (const 값 of ['임의의 고객 글', 'https://example.org', '발송', '--실행', '자료있음\n명령']) {
    await assert.rejects(준비(['숨고', '맞춤', 값], 호출), /정해진 조건/);
  }
  for (const 조건 of ['민원', '환불', '권리', '결제', '외부연락', '범위밖']) {
    assert.equal((await 준비(['크몽', '미정', 조건], 호출)).초안, null);
  }
  assert.equal(호출수, 0);
});

test('잘못된 답과 호출 실패는 전송 가능한 문안으로 취급하지 않는다', async () => {
  for (const 시작 of ['', null, '보장합니다.', 'https://example.org로 문의하세요.', '금액은 ２천원입니다.', '카톡으로 연락하세요.', '일정 확정입니다.']) {
    const 건 = await 준비(['숨고', '미정', '가격'], async () => ({ ...문장, 시작 }));
    assert.equal(건.초안, null);
    assert.equal(건.순서, '초안 재검토');
  }
  const 오류 = await 준비(['크몽', '15초', '기간'], async () => { throw Error('숨길 내용'); });
  assert.equal(오류.초안, null);
  assert.doesNotMatch(JSON.stringify(오류), /숨길 내용/);
});

test('지문만 남기고 같은 문의는 중복 기록하지 않으며 새 발화는 따로 처리한다', t => {
  const 폴더 = mkdtempSync(join(tmpdir(), 'pulse-inbox-test-'));
  t.after(() => rmSync(폴더, { recursive: true, force: true }));
  const 키 = s => createHash('sha256').update(s).digest('hex');
  const 확인 = (동작, 값) => 검토표시(동작, 값, 폴더);
  assert.equal(확인('--조회', 키('모의 문의')), '새 문의');
  assert.equal(확인('--기록', 키('모의 문의')), '이번에 기록');
  assert.equal(확인('--기록', 키('모의 문의')), '검토함');
  assert.equal(확인('--조회', 키('모의 문의')), '검토함');
  assert.equal(확인('--조회', 키('다음 발화')), '새 문의');
  assert.deepEqual(readdirSync(폴더), [키('모의 문의')]);
  assert.throws(() => 확인('--기록', '../other'));
  assert.throws(() => 확인('--삭제', 키('모의 문의')));
  writeFileSync(join(폴더, 키('모의 문의')), '잘못된 표시');
  assert.throws(() => 확인('--기록', 키('모의 문의')), /검토 기록/);
});
