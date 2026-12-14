import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('./public/shift/solio/index.html', import.meta.url), 'utf8');
const area = html.match(/<section\b[^>]*id="solio-consult"[^>]*>[\s\S]*?<\/section>/)[0];

test('기존 세 업무의 메일 수신자와 제목을 유지하고 초기 설정에만 작성 안내를 넣는다', () => {
  const links = [...area.matchAll(/<a\b[^>]*\bdata-solio-task="([^"]+)"[^>]*>/g)];
  assert.deepEqual(links.map(m => m[1]), ['setup', 'marketing', 'company']);
  const subjects = ['업무용 AI 환경 초기 설정', '홍보 글과 고객 답장 초안', '기업 업무 자동화'];
  for (const [i, [tag, task]] of links.entries()) {
    assert.match(tag, /class="[^"]*\bsc-link\b/);
    const url = new URL(tag.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
    assert.equal(url.protocol + url.pathname, 'mailto:hello@synk.im');
    assert.equal(url.searchParams.get('subject'), `솔리오 ${subjects[i]} 문의`);
    assert.deepEqual([...url.searchParams.keys()], task === 'setup' ? ['subject', 'body'] : ['subject']);
    if (task === 'setup') {
      const body = url.searchParams.get('body');
      assert.match(body, /막히는 점 한 줄/);
      assert.match(body, /공개 공고 링크 한 개.*공고 검토일 때만/);
      assert.match(body, /\r\n/);
      for (const term of ['개인정보', '원본', '계정']) assert.ok(body.includes(term));
    }
  }
});

test('초기 설정의 대조 예시와 메일 앱 없이 쓸 수 있는 문의 양식이 연결된다', () => {
  assert.match(html, /href="#solio-consult"/);
  assert.match(area, /href="https:\/\/www\.bizinfo\.go\.kr\/[^"]+PBLN_000000000125648"/);
  assert.match(area, /마감/);
  assert.match(area, /유료/);
  const visible = area.replace(/<details\b[\s\S]*?<\/details>/g, '');
  assert.match(visible, /가상 도예 공방/);
  assert.match(visible, /자동 자격 판정이나 선정 보장은 아닙니다/);
  assert.match(visible, /주최 측에 직접 확인/);
  assert.match(area, /SHIFT · AI 업무 자동화/);
  assert.doesNotMatch(area, /초기 설정 문의에만 해당합니다/);
  assert.match(area, /class="sc-alt"[\s\S]*?href="https:\/\/docs\.google\.com\/forms\/d\/e\/[^"]+\/viewform"/);
  assert.doesNotMatch(area, /<(?:form|input|script|iframe)\b/i);
});
