'use strict';

// 정본의 두 칸과 공고 한 건만 사용한다. 같은 문구도 지원 자격을 뜻하지 않는다.
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/;
// 줄 앞의 목록 기호 한 개만 허용한다. '제외 업종'처럼 조건을 바꾸는 말은 건너뛰지 않는다.
const label = /^(?:(?:[※○●□■◇◆▪▫•·∙ㆍ▶▷①-⑳*–—-]|[oOㅇ](?=\s)|(?:\d{1,3}|[가나다라마바사아자차카타파하])[.)]|\(\d{1,3}\))\s*)?(업종|업태|상품|제품|제출서류|구비서류)\s*[:：](.*)$/u;

function validField(value, limit) {
  // 정본의 clean/cleanMulti처럼 코드 포인트를 센다.
  return typeof value === 'string' && value.length <= 2 * limit &&
    !forbidden.test(value) && [...value].length <= limit;
}

function known(text) {
  return text !== '' && !text.includes('[확인 필요]') && !text.includes('[가림]');
}

function compareNotice(plan, text) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) ||
      !Object.hasOwn(plan, 'industry') || !Object.hasOwn(plan, 'products') ||
      !validField(plan.industry, 200) || !validField(plan.products, 1000) ||
      typeof text !== 'string' || text.length > 20000 || forbidden.test(text) || !text.trim()) {
    return {ok: false, code: 'VALUE'};
  }
  const lines = text.split(/\r\n?|\n/);
  if (lines.length > 300) return {ok: false, code: 'VALUE'};
  const fields = {industry: plan.industry.trim(), products: plan.products.trim()};
  if (!known(fields.industry) && !known(fields.products)) return {ok: false, code: 'NO_PLAN'};

  const comparisons = [], preparation = [];
  for (const [index, raw] of lines.entries()) {
    const row = raw.trim();
    if (!row) continue;
    const line = index + 1; // 공백 줄도 원문의 줄 번호에 포함한다.
    const match = label.exec(row);
    let kind = 'source';
    if (match) {
      const name = match[1], value = match[2].trim();
      if (name === '제출서류' || name === '구비서류') {
        if (known(value)) kind = 'documents';
      } else {
        const field = name === '업종' || name === '업태' ? 'industry' : 'products';
        const actual = fields[field];
        const status = !known(actual) || !known(value) ? 'unknown'
          : actual === value ? 'sameText' : 'differentText';
        comparisons.push({line, field, status});
        kind = 'condition';
      }
    }
    preparation.push({line, kind});
  }
  // 제목만 있거나 첨부가 빠져 있어도 원문 확인이 남는다.
  for (const kind of ['condition', 'documents']) {
    if (!preparation.some(item => item.kind === kind)) preparation.push({line: null, kind});
  }
  return {ok: true, comparisons, preparation, requiresReview: true};
}

module.exports = {compareNotice};
