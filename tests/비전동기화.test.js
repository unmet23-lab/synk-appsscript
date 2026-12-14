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

test('전사 철학과 기업소개서에서 두 사업부의 약속이 서로 바뀌거나 예전 비전으로 돌아가지 않는다', () => {
  const { synk, entertainment, shift } = loadVisions();
  const read = file => fs.readFileSync(path.join(path.dirname(sourcePath), file), 'utf8').replace(/\r\n/g, '\n');
  const corp = read('정본/SYNK/SYNK 기업소개서.txt');
  const division = read('정본/SYNK SHIFT/SYNK SHIFT 소개서.txt');
  assert.ok(withVisionBlock(corp, 'synk') === corp);
  assert.ok(withVisionBlock(division, 'shift') === division);
  for (const intro of [corp, read('SYNK_철학.md')]) {
    assert.ok(intro.includes(synk.headline));
    assert.ok(intro.includes(synk.subtext));
    for (const item of [entertainment, shift]) {
      assert.ok(intro.includes(item.name + '는 ' + item.headline), item.name);
    }
  }
});

test('철학과 존재 이유, 두 사업부와 대외 여섯 부서의 비전을 파생 소개에 전달한다', () => {
  const visions = loadVisions();
  assert.equal(visions.synk.headline, '즐거울 때, 가장 빠르게 흡수됩니다.');
  assert.equal(visions.synk.subtext, '사람들이 진정으로 원하는 것을 가장 즐겁고 자연스러운 방법으로 이루게 하고, 그 경험이 삶에 실질적인 가치로 남게 합니다.');
  assert.equal(visions.entertainment.headline, '사람의 마음을 움직이고, 경험의 세계를 넓힙니다.');
  assert.equal(visions.entertainment.subtext, '');
  // 12-14 옛 네 브랜드 절을 새 자리로 옮겼다. 옛 PATH 문장은 LIFE로, 옛 PULSE 전면 문장은 STUDIOS로 갔고 옛 LAB 키는 없다.
  // 지금의 PULSE는 고객사 광고와 브랜딩을 맡은 부서이고, 같은 날 유호님이 승인한 새 전면 문장을 쓴다.
  assert.equal(visions.lab, undefined);
  assert.equal(visions.pulse.headline, '고객사가 손님에게 먼저 떠올라 선택받도록 광고와 브랜딩을 만듭니다.');
  assert.equal(visions.pulse.subtext, '');
  assert.equal(visions.life.headline, '한국 유학부터 취업까지, 함께 준비합니다.');
  assert.ok(visions.life.subtext.startsWith('LIFE는 한국에서 공부하고 일하려는 외국인이'));
  assert.doesNotMatch(visions.life.subtext, /SYNK PATH|LAB에서/);
  assert.equal(visions.shift.headline, '사람이 상상한 것을 실제로 해낼 수 있는 능력을 확장합니다.');
  assert.equal(visions.shift.subtext, 'SYNK SHIFT는 PRODUCTS, LABS, ACADEMY 세 부서로 일합니다. PRODUCTS는 대표 제품 솔리오를 만들고 기업용 기술을 공급하며, LABS는 개인화 기술 모티프와 업무 자동화를 연구하고, ACADEMY는 1인 사업자와 창업자, 기업 실무자를 위한 AI 실무 교육과 도서를 맡습니다. 지금은 혼자 일하는 사람을 위한 PC 앱 솔리오의 미리보기판과 3분 웹 체험에서 오늘 급한 일의 순서와 사업계획서에서 고칠 부분을 먼저 확인해 볼 수 있고, 『실전 AI & 바이브 코딩 매뉴얼』 84쪽 전자책의 판매 페이지도 열어 두었습니다. 일할 때의 선호를 기억해 초안을 맞추는 모티프와 자동화 기술은 연구노트를 공개한 연구 단계이며, 기업과 공공기관, 1인 사장님을 위한 출강은 2027년 2월에 시작합니다.');
  assert.doesNotMatch(visions.shift.subtext, /강사 에이전시|실전 AI와 바이브/);
  assert.equal(visions.products.headline, '혼자 일하는 사람과 기업이 업무 정리와 점검에 바로 쓰는 AI 도구를 만듭니다.');
  assert.equal(visions.labs.headline, '일할 때의 선호를 기억해 초안을 맞추고 반복 업무를 덜어 주는 AI를 연구합니다.');
  assert.equal(visions.academy.headline, '1인 사업자와 기업 실무자가 현업에 바로 쓰는 AI 실무 교육을 만듭니다.');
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
  assert.throws(() => loadVisions(source.replace('### 전면 비전\n\n' + visions.entertainment.headline, '')), /찾을 수 없습니다: SYNK 엔터테인먼트/);
  // SHIFT 서브텍스트 문단을 지우면 바로 아래 부서(PRODUCTS) 절의 글을 대신 읽지 않는다.
  const shiftSubtext = /(## SYNK SHIFT\n[\s\S]*?### 서브텍스트\n)[\s\S]*?(?=\n### )/;
  assert.match(source, shiftSubtext);
  assert.throws(() => loadVisions(source.replace(shiftSubtext, '$1')), /필요한 서브텍스트/);
  assert.throws(() => loadVisions(source.replace('#### 전면 비전\n\n' + visions.life.headline, '')), /전면 문장/);
  // 사업부의 전면 문장이 빠지면 그 아래 부서의 문장을 대신 읽지 않는다.
  assert.throws(() => loadVisions(source.replace('### 전면 비전\n\n' + visions.shift.headline, '')), /전면 문장/);
  // 부서의 전면 문장이 빠지면 다음 부서의 문장을 대신 읽지 않는다.
  assert.throws(() => loadVisions(source.replace('#### 전면 비전\n\n' + visions.products.headline, '')), /찾을 수 없습니다: PRODUCTS$/);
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
