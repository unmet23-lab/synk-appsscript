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
  // 2026-12-23부터 대조 예시는 한 줄로 접어 둔다. 예시를 펼치면 한계 문장도 같은 칸에서 함께 보인다
  const example = area.match(/<details class="sc-more[^"]*">[\s\S]*?<\/details>/)[0];
  assert.match(example, /가상 도예 공방/);
  assert.match(example, /자동 자격 판정이나 선정 보장은 아닙니다/);
  assert.match(example, /주최 측에 직접 확인/);
  assert.match(area.replace(/<details\b[\s\S]*?<\/details>/g, ''), /일회성 구축은 월 구독과 별개입니다[\s\S]*현재는 상담만 받습니다/);
  assert.match(area, /SHIFT · AI 업무 자동화/);
  assert.doesNotMatch(area, /초기 설정 문의에만 해당합니다/);
  assert.match(area, /class="sc-alt"[\s\S]*?href="https:\/\/docs\.google\.com\/forms\/d\/e\/[^"]+\/viewform"/);
  assert.doesNotMatch(area, /<(?:form|script|iframe)\b/i);
  // 적는 칸은 접힌 시간 계산의 숫자 네 칸뿐이고, 이름표가 없어 어디로도 보내지지 않는다
  const inputs = [...area.matchAll(/<input\b[^>]*>/g)].map(([tag]) => tag);
  assert.deepEqual(inputs.map((tag) => tag.match(/id="([^"]+)"/)[1]), ['fit-count', 'fit-before', 'fit-after', 'fit-hourly']);
  for (const tag of inputs) assert.doesNotMatch(tag, /\sname=/);
});
