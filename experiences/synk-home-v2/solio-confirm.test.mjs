// node --test experiences/synk-home-v2/solio-confirm.test.mjs
// 주문 조건이 보이지 않을 때도 고객이 제목으로 이 페이지를 찾을 수 있어야 한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHash } from 'node:crypto';

const html = readFileSync(new URL('./public/shift/solio/confirm/index.html', import.meta.url), 'utf8');
const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)[1];
const [always, details] = main.split(/<article\b[^>]*\bhidden\b[^>]*>/i);

test('링크가 없거나 만료되어도 주문 확인 제목과 안내가 남는다', () => {
  assert.equal(main.match(/<h1\b/gi)?.length, 1);
  assert.match(always, /<h1>\s*주문 확인\s*<\/h1>/);
  assert.match(always, /<p id="status" role="status">/);
  assert.doesNotMatch(always, /\bhidden\b|id="item"|<button\b/i);
});

test('상품과 답장 선택은 상세 영역에서만 주문 확인의 하위 제목으로 열린다', () => {
  assert.ok(details, '링크를 확인하기 전에는 상품과 답장 선택을 숨긴다');
  const article = details.split('</article>')[0];
  assert.match(article, /<h2 id="item"><\/h2>/);
  assert.match(article, /<h2>이대로 진행할까요\?<\/h2>/);
  assert.match(article, /<button id="ok">/);
  assert.match(article, /<button id="edit">/);
});

test('제목 모양을 바꾸면 새 스타일 파일을 불러온다', () => {
  const css = readFileSync(new URL('./public/shift/solio/confirm/confirm.css', import.meta.url), 'utf8');
  const version = createHash('sha256').update(css.replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
  assert.ok(html.includes('href="./confirm.css?v=' + version + '"'));
});
