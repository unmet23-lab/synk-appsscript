'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { syncVisionSources } = require('../tools/비전동기화.js');
const { loadVisions, withVisionBlock, sourcePath } = require('../tools/lib/비전정본.js');

// 2026-10-02 GAS 상담 지식(contents_상담AI.js)은 상담 AI와 함께 지웠다. 비전을 옮겨 적는 곳은 대외 FAQ 하나다.
function fixture(t, faqEnd = '<!-- synk-vision:faq:end -->') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-vision-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'docs/정본/SYNK'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/정본/SYNK/SYNK FAQ.txt'), [
    '앞의 상품 조건 그대로', '<!-- synk-vision:faq:start -->', '이전 문장', faqEnd, '뒤의 안내 그대로',
  ].join('\r\n'));
  return root;
}

test('대외 FAQ가 지금 비전 정본과 같다', () => {
  assert.deepEqual(syncVisionSources({ check: true }).changed, []);
});

test('10-02 개인화 엔진 기업 비전과 12-14 두 사업부 여섯 부서 자리를 파생 소개에 전달한다', () => {
  const visions = loadVisions();
  assert.equal(visions.synk.headline, '누구에게나 확실히 도움이 되는 개인화 엔진을 만듭니다.');
  assert.equal(visions.synk.subtext, 'SYNK는 개인화 엔진 아틀라스를 만드는 기업입니다. 20대부터 60대까지 남녀노소 누구든 게임을 하거나 배우고 공부할 때, 컨설팅을 받을 때 그 사람의 목표와 상황에 맞는 도움을 받게 합니다. 한국어 교육, 기업의 AI 활용, 콘텐츠, 유학·취업 준비는 이 엔진이 쓰이는 분야입니다.');
  // 12-14 옛 네 브랜드 절을 새 자리로 옮겼다. 옛 PATH 문장은 LIFE로, 옛 PULSE 전면 문장은 STUDIOS로 갔고 LAB과 PULSE 키는 없다.
  assert.equal(visions.lab, undefined);
  assert.equal(visions.pulse, undefined);
  assert.equal(visions.life.headline, '한국 유학부터 취업까지, 함께 준비합니다.');
  assert.ok(visions.life.subtext.startsWith('LIFE는 한국에서 공부하고 일하려는 외국인이'));
  assert.doesNotMatch(visions.life.subtext, /SYNK PATH|LAB에서/);
  // 10-22 SHIFT BM 결정(첫째 강의·학교 AI 진로 강의·강사 에이전시, 둘째 AI 업무 자동화 — 10-06 개인화 서비스 도입·운영 대신)의 문장.
  // 전면 문장은 10-17 확정 그대로다. 파생 소개에는 서브텍스트 첫 문단만 간다. 12-13 조직에 맞춘 새 서브텍스트는 유호님 확인 뒤 바꾼다.
  assert.equal(visions.shift.headline, '기업이 AI와 개인화 기술을 자기 업무와 고객 서비스에 활용하도록 돕습니다.');
  assert.equal(visions.shift.subtext, '학교·기업·기관에서 AI 시대에 필요한 역량을 강의하고, 강의를 들은 기업의 반복 업무를 AI로 자동화해 고정비를 줄입니다. 학교에서는 AI 시대에 진로를 어떻게 맞춰 가고 어떤 소양을 준비할지 다루는 AI 진로 강의도 합니다. 강의가 첫째 사업이고, 강사를 찾아 의뢰에 맞게 배정하는 강사 에이전시도 함께 맡습니다.');
  assert.equal(visions.studios.headline, '음악과 영상, 캐릭터의 이야기로 다시 찾고 싶은 작품을 만듭니다.');
  assert.equal(visions.studios.subtext, '');
  const block = withVisionBlock('# STUDIOS\n\n기존 본문', 'studios');
  assert.ok(block.includes('**' + visions.studios.headline + '**\n<!-- synk-vision:end -->'));
  assert.ok(block.endsWith('기존 본문'));
  assert.equal(withVisionBlock(block, 'studios'), block);
});

test('선택적 부연은 전면 문장이나 SYNK·SHIFT 부연 누락을 숨기지 않는다', () => {
  const source = fs.readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');
  const visions = loadVisions();
  assert.deepEqual(loadVisions(source.replace(/\n/g, '\r\n')), visions);
  assert.throws(() => loadVisions(source.replace(visions.synk.subtext, '')), /필요한 서브텍스트/);
  // SHIFT 서브텍스트는 두 문단이다. 첫 문단만 지우면 둘째 문단이 서브텍스트로 올라오므로 구간 전체를 지운다.
  const shiftSubtext = /(## SYNK SHIFT\n[\s\S]*?### 서브텍스트\n)[\s\S]*?(?=\n## )/;
  assert.match(source, shiftSubtext);
  assert.throws(() => loadVisions(source.replace(shiftSubtext, '$1')), /필요한 서브텍스트/);
  assert.throws(() => loadVisions(source.replace('#### 전면 비전\n\n' + visions.life.headline, '')), /전면 문장/);
  // 사업부의 전면 문장이 빠지면 그 아래 부서의 문장을 대신 읽지 않는다.
  assert.throws(() => loadVisions(source.replace('### 전면 비전\n\n' + visions.shift.headline, '')), /전면 문장/);
});

test('읽기 전용 대조는 쓰지 않고 재생성은 주변 조건과 줄바꿈을 보존한다', t => {
  const root = fixture(t);
  const visions = loadVisions();
  const faqPath = path.join(root, 'docs/정본/SYNK/SYNK FAQ.txt');
  const original = fs.readFileSync(faqPath, 'utf8');
  assert.equal(syncVisionSources({ root, check: true, visions }).changed.length, 1);
  assert.equal(fs.readFileSync(faqPath, 'utf8'), original);
  assert.equal(syncVisionSources({ root, visions }).written, 1);
  const faq = fs.readFileSync(faqPath, 'utf8');
  assert.ok(faq.startsWith('앞의 상품 조건 그대로\r\n'));
  assert.ok(faq.endsWith('\r\n뒤의 안내 그대로'));
  assert.ok(faq.includes(visions.synk.headline));
  assert.ok(faq.includes(visions.synk.subtext));
  assert.ok(faq.includes('**LIFE의 비전**\r\n\r\n**' + visions.life.headline + '**'));
  assert.equal(faq.includes(visions.life.subtext), false);
  assert.equal(faq.replace(/\r\n/g, '').includes('\n'), false);
  assert.equal(syncVisionSources({ root, visions }).written, 0);
});

test('표시 구간이 잘못되면 파일을 바꾸지 않는다', t => {
  const root = fixture(t, '끝 표식 없음');
  const faqPath = path.join(root, 'docs/정본/SYNK/SYNK FAQ.txt');
  const before = fs.readFileSync(faqPath);
  assert.throws(() => syncVisionSources({ root }), /비전 표시 구간/);
  assert.deepEqual(fs.readFileSync(faqPath), before);
});
