'use strict';
// 정기 납품 계약과 근무 조건을 구분한다. 금액은 다른 공고나 요약에 나온 숫자로 보완하지 않는다.
function 영상의뢰(card) {
  const facts = Array.isArray(card?.facts) ? card.facts : [];
  const value = name => facts.find(f => f?.name === name)?.value;
  const text = (...parts) => parts.filter(x => typeof x === 'string').join(' ').normalize('NFKC').trim();
  const budget = text(value('예산') ?? value('Budget') ?? card?.budget);
  const body = text(card?.title, card?.summary, card?.eligibility, card?.signal, card?.evidence, budget,
    ...facts.flatMap(f => [f?.value, f?.quote]));
  // [Hiring]에도 한 편을 맡기는 글이 있다. 직함만 있거나 포트폴리오 제출 분량만 있는 글은 발주로 보지 않는다.
  const commissioned = /\b(?:for|deliver|produce|create|edit)\s+(?:a|one|two|three|\d{1,3})\s+(?:\d+[- ]?(?:s|seconds?|minutes?)\s+)?(?:(?:product|social|promo|brand|short|vertical)\s+){0,2}(?:ads?|videos?|commercials?|films?|reels?|clips?)\b(?![ -]+(?:edit\w*|produc\w*|creat\w*|design\w*|animat\w*|specialists?|directors?|artists?|makers?|roles?|positions?|jobs?|managers?|team)\b)/i.test(body);
  const project = commissioned || /제작\s*(?:의뢰|요청|외주|용역|발주)|제안\s*요청|외주|발주\s*공고|입찰|제작사\s*모집|납품|편당|\b(?:rfp|rfq|request for proposals?|project[- ]based|fixed[- ](?:price|fee)|deliverables?|per (?:video|project|deliverable)|production (?:company|studio|partner)|(?:studio|vendor) (?:needed|to (?:produce|deliver))|creative brief|fixed total fee)\b/i.test(body);
  const staff = /정규직|직원\s*채용|개인만|개인\s*채용|근무지|연봉|월급|상근|상주\s*(?:필수|근무)|\b(?:(?:full|part)[ -]?time|salary|salaried|employee[s]? only|no agencies|individuals only|per annum|mon(?:day)?\s*[-–]\s*fri(?:day)?\s+\d{1,2}(?:am|pm|:\d\d)|hours?\s*(?:\/|per)\s*week)\b/i.test(body);
  const role = /채용|구인|계약직|직원\s*모집|\b(?:hiring|vacancy|job opening|join our team|position|video editors?|apply for the role)\b|(?:\/|per\s+)(?:mo(?:nth)?|year)\b/i.test(body);
  const vacancy = staff || (!project && role);
  const priced = /(?:USD|EUR|KRW|JPY|GBP|INR|[$€£¥₹])\s*[1-9][\d,]*|[1-9][\d,]*\s*(?:달러|유로|엔|만?\s*원|(?:USD|EUR|KRW|JPY|GBP|INR)\b)/i.test(budget)
    && !/(?:\/|per\s+)(?:hour|hr|h)\b|시급|시간당/i.test(budget);
  const recurring = /월\s*(?:단위|정기|고정)|매월|\b(?:monthly retainer|every month|per month|retainer agreement)\b/i.test(body);
  return { vacancy, project, priced, recurring };
}
module.exports = { 영상의뢰 };
