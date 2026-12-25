// 상담에서 검증할 가격과 납품 범위. 결제, 권한, 구매 내역과 연결하지 않는다.
import { addDays, isYmd, won } from './catalog.mjs';

// 2026년 12월 16일에 유호님이 정한 요금제 셋이다. 봇 개수가 아니라 봇이 일하는 횟수로 나눈다. 회사는 별도 견적으로만 받는다.
const plans = [
  ['free', '무료', 0, '사업계획서 초안과 기본 점검부터 직접 해 보고, 봇의 결과를 일주일에 한 번 받아 보고 싶은 경우'],
  ['basic', '기본', 19900, '혼자 운영하면서 봇이 매일 밤 챙긴 일을 아침마다 받고 싶은 경우'],
  ['ultra', '울트라', 99000, '하루 세 번 챙겨 받고, 중요한 글의 품질과 한 달에 한 번 사람의 점검까지 필요한 경우'],
  ['enterprise', '기업 맞춤형', null, '여러 직원이 일을 나누고 검토와 승인을 맡거나 사내 시스템 연결이 필요한 경우'],
];

const setups = [
  {
    // 손님이 보는 https://synk.im/shift/solio/ 의 「유료 맞춤 설정」과 같은 약속이다. 한쪽을 고치면 다른 쪽도 고친다.
    id: 'starter', title: '주문 업무 맞춤 설정', price: 490000,
    scope: '담당자와 Windows PC 1대에서 주문 업무 하나를 맞춘다. 가격표, 재료와 원가, 가게 기준을 함께 입력하고 연습 주문 두 건으로 확인한다. 세금과 총액, 지원 기간, 작업 범위는 시작 전에 서면으로 정한다.',
    handoff: 'Windows PC 1대 설정과 한 장 안내',
    test: '첫 연습 주문으로 답장 초안과 견적, 일정을 확인한다. 둘째 연습 주문은 사장님이 직접 실행한다.',
  },
  {
    id: 'marketing', title: '마케팅과 고객 응대 자동화', price: 1490000,
    scope: '상품 하나를 골라 문의 답장과 홍보 문구 초안을 만들고, 사장님이 확인할 단계를 정한다.',
    handoff: '상품 조건표, 답장과 홍보 초안 예시, 잘못된 약속을 걸러내는 검토표',
    test: '가상 문의에서 금액과 마감 조건을 대조하고, 정보가 빠지면 확답을 보류하는지 확인한다. 발송과 게시는 직접 한다.',
  },
  {
    id: 'company', title: '기업 업무 자동화', price: 3000000, minimum: true,
    scope: '먼저 부서 하나의 반복 업무를 고른다. 연동 대상과 담당자, 예외 처리를 확인한 뒤 별도로 견적을 낸다.',
    handoff: '업무 흐름도, 합의한 시범 업무, 담당자별 검토와 중단 및 복구 절차',
    test: '가상 자료로 정상 처리, 입력 누락, 담당자 반려와 재시작을 재현한다. 별도 합의 전에는 실제 시스템에 연결하지 않는다.',
  },
];

function choose(value, choices, idOf, label) {
  if (value === undefined) return null;
  const entry = choices.find(item => idOf(item) === value);
  if (!entry) throw new Error(`${label} 선택값을 확인하세요. 가능한 값은 ${choices.map(idOf).join(', ')}입니다.`);
  return entry;
}

const monthly = price => price === null ? '별도 견적' : won(price);
const once = item => won(item.price) + (item.minimum ? '부터' : '');

export function solioBrief({ plan, setup, date } = {}) {
  const p = choose(plan, plans, row => row[0], '월 이용료');
  const s = choose(setup, setups, item => item.id, '구축 서비스');
  if (date !== undefined && (!isYmd(date) || !isYmd(addDays(date, 30)))) {
    throw new Error('설치일과 30일 후를 YYYY-MM-DD로 표시할 수 있는 날짜를 입력하세요.');
  }
  if (date !== undefined && !p && !s) throw new Error('설치일을 넣으려면 요금제나 구축 서비스를 고르세요.');

  const lines = [
    '# 솔리오 도입 상담', '',
    '내부 검토용입니다. 금액은 시험 제안가이며 결제나 자동 갱신은 발생하지 않습니다.',
    '현재 무료 미리보기와 도서 구매자의 기존 혜택은 그대로입니다. 구축과 월 이용은 따로 선택합니다.', '',
    '월 요금제 셋은 2026년 12월 16일에 정했습니다. 봇이 정해진 때마다 일하는 기능과 크레딧은 짓는 중이라 아직 팔지 않습니다.', '',
    '2026년 12월 14일 기준으로 Windows 개발판에서만 검증한 자동 수집과 답장 기능은 일반 설치판에서 약속하지 않습니다. 고객 환경에서 직접 확인한 범위만 견적에 넣습니다.', '',
  ];
  if (!p && !s) {
    lines.push('## 어떤 일을 매달 맡길까', '', '| 요금제 | 월 이용료 | 상담할 상황 |', '|---|---:|---|');
    for (const [, title, price, fit] of plans) lines.push(`| ${title} | ${monthly(price)} | ${fit} |`);
    lines.push('', '## 처음에 무엇을 도와드릴까', '', '| 일회성 구축 | 제안가 | 범위 |', '|---|---:|---|');
    for (const item of setups) lines.push(`| ${item.title} | ${once(item)} | ${item.scope} |`);
  } else {
    lines.push('## 비용을 나눠 보기', '',
      `- 일회성 구축비는 ${s ? once(s) + ' (' + s.title + ')' : '선택하지 않음'}`,
      `- 월 이용료는 ${p ? monthly(p[2]) + ' (' + p[1] + ')' : '선택하지 않음'}`);
    if (p && s) {
      lines.push(p[2] === null
        ? '- 월 이용료를 협의하기 전에는 첫 달 합계를 정할 수 없습니다.'
        : `- 같은 달에 시작할 때 두 항목의 합계는 ${won(p[2] + s.price)}${s.minimum ? '부터' : ''}`);
    }
    if (p) lines.push('', '### 이 요금제를 검토할 이유', '', p[3]);
    if (s) lines.push('', '### 구축 범위', '', s.scope, '', '### 전달할 자료', '', s.handoff, '', '### 인수 시험', '', s.test);
  }
  lines.push('', '## 합의 전에 확인할 사항', '',
    '- [ ] 최근 반복한 일 한 건과 빈도, 지금 걸리는 시간, 잘못되면 중단할 조건을 확인한다.',
    '- [ ] 현재 설치판에서 할 수 있는 일과 개발 중인 일을 구분한다. 직접 실행과 자동 준비를 구별한다.',
    '- [ ] 외부 AI 계정과 이용료, 포함량, 추가 작업, 세금과 지원 기간은 확정 전 별도로 확인한다.',
    '- [ ] 가상 자료로 검증하고 실제 고객 정보나 비밀번호를 이 표에 적지 않는다.');
  if (p || s) {
    const when = days => date ? ' (' + addDays(date, days) + ')' : '';
    lines.push('', '## 도입 후 기록', '',
      `- [ ] 첫날${when(0)} 기존 방식으로 한 건에 고객 ___분, 지원 인력 ___분. 검토와 수정에 든 시간까지 포함한다.`,
      `- [ ] 7일 후${when(7)} 자동으로 준비된 횟수 ___회, 직접 실행한 횟수 ___회, 실제로 쓴 횟수 ___회.`,
      `- [ ] 30일 후${when(30)} 같은 업무 한 건에 고객 ___분, 지원 인력 ___분. 수정과 복구를 각각 한 번씩 포함한다.`,
      '- [ ] 재사용 여부, 계속 쓸 의사, 실제 재결제를 구분한다. 답을 받지 못하면 미확인으로 둔다.');
  }
  const key = p || s ? [plan, setup, date].filter(Boolean).join('_') : '비교';
  return { name: `솔리오_${key}.md`, markdown: lines.join('\n') + '\n' };
}
