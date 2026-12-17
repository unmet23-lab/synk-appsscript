// SYNK 모티프 3단계 Pillar 1 — 5단계 선제적 촉매(외부 패키지 무의존 순수 ESM).
// - 정적 단방향 공개 수요 목록 10종(내부 오리진 · 실측 원문 0바이트)
// - 제안 카드 + 3갈래 마인드맵 + 선완성 초안 1장 + 4단계 분리 계측(원장 사건 6종은 ledger.mjs가 접는다)
// - fail-closed 가드: 삭제 유예 · 격리 · 만 14세 미만 동결/확인 대기, 회사 칸 의도 제한, 고위험 근거 제외,
//   금지선(forbidden_lines · universal_core.forbid_list · blocked_topics) 필터, 최근 7일 주 2회 상한
// 설계 정본: docs/오리진/SYNK_모티프_3단계_확장설계.md 2절 · 5-1절 · 5-3절

import { COMPANY_ALLOWED_INTENTS, PACKET_INTENTS, humanSlotLabel } from './constants.mjs';
import { FAMILY_PRIVATE_SENSITIVE_RE, HEALTH_SENSITIVE_RAW_RE, runDeterministicGate } from './gate.mjs';

export const CATALYST_WEEKLY_CAP = 2;
export const CATALYST_DRAFT_MAX_CHARS = 4000;
export const CATALYST_L4_EDIT_RATIO_MAX = 0.35;
export const CATALYST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// 설계서 5-1절 확정 문구(원문 고정)
export const CATALYST_TEXT = Object.freeze({
  tabCatalyst: '제안과 초안',
  catalystHeading: '먼저 준비한 제안과 초안',
  catalystNote: '자주 하시는 일과 확정된 선호를 바탕으로 바로 쓸 수 있는 3갈래 계획과 첫 초안을 미리 준비합니다.',
  catalystRefreshBtn: '맞춤 제안 확인',
  catalystReasonLabel: '준비한 이유',
  catalystMetaLabel: '예상 시간과 비용',
  catalystDoneLabel: '완료 기준',
  catalystMapPrompt: '마음에 드는 갈래 하나를 고르면 바로 쓸 수 있는 초안 1장을 만들어 드립니다.',
  catalystAcceptBtn: '이 갈래로 초안 만들기',
  catalystDismissBtn: '이번에는 넘기기',
  catalystDraftHeading: '선완성 초안',
  catalystSaveEditBtn: '수정 내용 반영',
  catalystCopyDraftBtn: '초안 복사',
  catalystMarkUsedBtn: '실제로 사용했어요',
  catalystHumanNotice: '새 결제, 한도 초과 작업, 대외 발송, 공개 게시는 내용을 직접 확인한 뒤 실행해 주세요.',
  catalystEmpty: '반복 과업이나 작업 선호를 한두 가지 적어 두시면 바로 쓸 수 있는 제안과 초안을 준비해 드립니다.',
  catalystWeeklyCap: '이번 주 맞춤 제안을 모두 준비해 두었습니다. 아래 제안에서 갈래를 골라 이어서 써 보세요.',
  catalystWeeklyCapEmpty: '이번 주 맞춤 제안 2건을 모두 확인했습니다. 다음 주에 새 제안을 준비해 드립니다.',
  catalystGuarded: '현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.',
  catalystCopied: '초안을 클립보드에 복사했습니다.',
  catalystUsedDone: '실제 사용 기록을 반영했습니다.',
});

export const CATALYST_PLACEHOLDERS = Object.freeze({
  amount: '[직접 입력: 금액]',
  date: '[직접 입력: 날짜]',
  target: '[직접 입력: 대상]',
});

const ph = CATALYST_PLACEHOLDERS;
const branch = (branch_id, label, summary, steps, draft) =>
  Object.freeze({ branch_id, label, summary, steps: Object.freeze([...steps]), draft: Object.freeze([...draft]) });
const template = def =>
  Object.freeze({
    ...def,
    estimated_cost_note: '추가 비용 없음',
    slot_keys: Object.freeze([...def.slot_keys]),
    branches: Object.freeze([...def.branches]),
  });

// 5-3절 확정 제목 · 이유 · 완료 기준(원문 고정). 초안 틀은 세 자리표시자만 쓰고 출처 없는 숫자 · 가격을 만들지 않는다.
export const PUBLIC_DEMAND_CATALOG = Object.freeze([
  template({
    template_id: 'quote_reply_kit',
    intent_enum: 'work_biz',
    title: '고객 견적 안내 첫 답장 초안',
    reason_line: '저장하신 업무 반복 과업과 답변 선호를 바탕으로 준비했습니다.',
    done_criteria: '핵심 범위와 제외 항목이 담긴 첫 답장 1통을 직접 확인한 뒤 보낼 수 있게 정리합니다.',
    estimated_time_min: 10,
    slot_keys: ['recurring_tasks', 'recurring_work', 'customer_segment', 'deliverable_style', 'industry'],
    keywords: /견적|답장|문의|고객|상담|회신/iu,
    branches: [
      branch('scope_first', '범위 먼저 안내', '포함 범위와 제외 항목을 먼저 밝혀 오해를 줄이는 답장', ['포함 범위 확인', '제외 항목 한 줄 정리', '금액과 회신 기한 채우기'], [
        `안녕하세요, ${ph.target}님. 문의 주신 내용 잘 받았습니다.`,
        '이번 견적에는 요청하신 핵심 작업이 포함되며, 범위 밖 작업과 추가 수정은 따로 협의드리겠습니다.',
        `말씀해 주신 범위를 기준으로 한 예상 비용은 ${ph.amount}입니다.`,
        `${ph.date}까지 회신 주시면 일정에 맞춰 바로 준비하겠습니다. 감사합니다.`,
      ]),
      branch('fast_reply', '빠른 첫 회신', '상세 견적 전에 문의 확인과 전달 일정부터 알리는 답장', ['문의 받은 사실 알리기', '상세 견적 전달 날짜 약속', '추가로 필요한 정보 묻기'], [
        `안녕하세요, ${ph.target}님. 보내 주신 문의 잘 받았습니다.`,
        `정확한 견적은 ${ph.date}까지 정리해 다시 보내 드리겠습니다.`,
        '그 전에 원하시는 일정과 꼭 들어가야 할 내용을 알려 주시면 더 정확하게 준비하겠습니다.',
        '편하게 회신 주세요. 감사합니다.',
      ]),
      branch('option_compare', '선택지 비교형', '기본안과 확장안 두 가지로 나눠 고르기 쉽게 만든 답장', ['기본안 범위 정리', '확장안 추가 항목 정리', '두 안의 금액 자리 채우기'], [
        `안녕하세요, ${ph.target}님. 문의 주신 내용을 바탕으로 두 가지 안을 준비했습니다.`,
        `기본안은 요청하신 핵심 작업만 담았고 예상 비용은 ${ph.amount}입니다.`,
        `확장안은 기본안에 추가 작업을 더한 구성이며 예상 비용은 ${ph.amount}입니다.`,
        `원하시는 안을 ${ph.date}까지 알려 주시면 바로 진행하겠습니다. 감사합니다.`,
      ]),
    ],
  }),
  template({
    template_id: 'weekly_priority_brief',
    intent_enum: 'work_biz',
    title: '이번 주 핵심 과업 3선 정리',
    reason_line: '우선순위 기준과 업무 선호를 바탕으로 이번 주 집중 순서를 잡았습니다.',
    done_criteria: '이번 주 반드시 끝낼 일 3개와 보류할 일을 한 장으로 확정합니다.',
    estimated_time_min: 15,
    slot_keys: ['priority_rule', 'decision_style', 'recurring_tasks', 'time_budget', 'decision_bottleneck'],
    keywords: /우선순위|이번\s*주|주간|핵심\s*과업|마감|할\s*일|일정/iu,
    branches: [
      branch('deadline_first', '마감 순서', '마감이 가까운 일부터 세 가지를 고르는 정리', ['마감 날짜 모으기', '가까운 순서 세 가지 고르기', '나머지 보류 표시'], [
        `1순위: ${ph.date} 마감 과업`,
        `2순위: ${ph.date} 마감 과업`,
        `3순위: ${ph.date} 마감 과업`,
        '보류: 이번 주에 하지 않아도 되는 일',
      ]),
      branch('impact_first', '영향 큰 일 먼저', '결과에 가장 큰 영향을 주는 일부터 세 가지를 고르는 정리', ['이번 주 성과에 직결되는 일 찾기', '영향 큰 순서 세 가지 고르기', '나머지 보류 표시'], [
        '1순위: 이번 주 결과를 가장 크게 바꾸는 일',
        '2순위: 다른 일의 막힘을 푸는 일',
        `3순위: ${ph.target}에게 약속한 일`,
        '보류: 영향은 작고 시간이 많이 드는 일',
      ]),
      branch('energy_fit', '시간대 맞춤', '집중이 잘 되는 시간대에 무거운 일을 배치하는 정리', ['집중 잘 되는 시간대 확인', '무거운 일 세 가지 배치', '가벼운 일은 자투리 시간으로'], [
        '집중 시간: 가장 무거운 과업 1개',
        '두 번째 집중 시간: 다음으로 무거운 과업 1개',
        `${ph.date}: 마무리 점검이 필요한 과업 1개`,
        '자투리 시간: 답장과 정리 같은 가벼운 일',
      ]),
    ],
  }),
  template({
    template_id: 'client_followup_nudge',
    intent_enum: 'work_biz',
    title: '미회신 고객 정중한 확인 메시지',
    reason_line: '고객 응대 선호와 간결한 전달 방식을 반영해 준비했습니다.',
    done_criteria: '부담 주지 않으면서 다음 일정을 묻는 짧은 확인 메시지 1통을 완성합니다.',
    estimated_time_min: 5,
    slot_keys: ['customer_segment', 'recurring_work', 'recurring_tasks', 'deliverable_style'],
    keywords: /고객|회신|후속|연락|팔로업|거래처|미팅/iu,
    branches: [
      branch('soft_check', '가볍게 안부', '안부와 함께 가볍게 진행 여부를 묻는 메시지', ['안부 한 줄', '지난 제안 상기', '편한 회신 요청'], [
        `안녕하세요, ${ph.target}님. 잘 지내고 계신지요.`,
        '지난번 말씀 나눈 내용이 어떻게 정리되고 있는지 궁금해 연락드렸습니다.',
        '편하실 때 짧게라도 회신 주시면 다음 준비에 큰 도움이 됩니다.',
      ]),
      branch('schedule_ask', '다음 일정 묻기', '다음 미팅이나 결정 일정을 구체적으로 묻는 메시지', ['지난 대화 요약', '가능한 날짜 제안', '회신 방법 안내'], [
        `안녕하세요, ${ph.target}님. 지난번 논의 이어서 연락드립니다.`,
        `혹시 ${ph.date} 즈음 다음 일정을 잡을 수 있을지 여쭙고 싶습니다.`,
        '편한 시간을 알려 주시면 그에 맞추겠습니다.',
      ]),
      branch('value_reminder', '도움 되는 정보와 함께', '고객에게 도움 되는 정보 한 가지를 곁들인 메시지', ['고객에게 맞는 정보 한 가지 고르기', '정보와 함께 안부', '부담 없는 회신 요청'], [
        `안녕하세요, ${ph.target}님. 지난번 이야기와 관련해 참고하실 만한 내용이 있어 함께 전해 드립니다.`,
        '필요하시면 자세한 내용도 정리해 드리겠습니다.',
        '진행 여부는 편하실 때 알려 주세요.',
      ]),
    ],
  }),
  template({
    template_id: 'meeting_action_memo',
    intent_enum: 'work_biz',
    title: '회의 결론과 할 일 1장 요약',
    reason_line: '결론 우선 정리 선호를 반영해 회의 직후 바로 공유할 틀을 준비했습니다.',
    done_criteria: '결정 사항과 담당자, 기한이 드러나는 요약본 1장을 마무리합니다.',
    estimated_time_min: 10,
    slot_keys: ['conclusion_order', 'recurring_tasks', 'recurring_work', 'deliverable_style', 'answer_structure'],
    keywords: /회의|미팅|회의록|요약|결론|공유/iu,
    branches: [
      branch('decision_list', '결정 사항 중심', '정해진 것과 남은 것을 먼저 보여 주는 요약', ['결정 사항 모으기', '남은 쟁점 표시', '담당과 기한 붙이기'], [
        '오늘 정한 것: 회의에서 합의한 결정 사항',
        '아직 남은 것: 다음 회의에서 다룰 쟁점',
        `할 일: ${ph.target} 담당, ${ph.date}까지`,
      ]),
      branch('owner_table', '담당자별 정리', '사람마다 맡은 일과 기한을 한눈에 보여 주는 요약', ['참석자 이름 적기', '사람별 할 일 한 줄', '기한 붙이기'], [
        `${ph.target}: 맡은 일 한 줄, ${ph.date}까지`,
        `${ph.target}: 맡은 일 한 줄, ${ph.date}까지`,
        `다음 회의: ${ph.date}`,
      ]),
      branch('share_message', '바로 보내는 공유 메시지', '참석자에게 바로 보낼 짧은 공유 메시지', ['결론 한 줄', '할 일과 담당 세 줄', '다음 회의 날짜'], [
        '오늘 회의 결론 공유드립니다.',
        `결정: 회의에서 합의한 내용 한 줄`,
        `할 일: ${ph.target} 담당, ${ph.date}까지`,
        '빠진 내용이 있으면 편하게 말씀해 주세요.',
      ]),
    ],
  }),
  template({
    template_id: 'shortform_hook_draft',
    intent_enum: 'writing_shortform',
    title: '숏폼 첫 3초 도입과 구성 초안',
    reason_line: '창작 분야와 선호하는 호흡을 바탕으로 첫 문장 틀을 준비했습니다.',
    done_criteria: '시선을 잡는 첫 문장과 3단 전개 뼈대 1편을 완성합니다.',
    estimated_time_min: 15,
    slot_keys: ['creative_genre', 'hook_preference', 'reference_tone', 'audience_feel', 'draft_format', 'recurring_tasks'],
    keywords: /숏폼|릴스|쇼츠|틱톡|영상|도입|훅|콘텐츠/iu,
    branches: [
      branch('question_hook', '질문으로 시작', '보는 사람에게 질문을 던지며 시작하는 구성', ['궁금증을 여는 질문 한 줄', '답을 보여 주는 장면', '마무리 한 줄'], [
        `첫 문장: ${ph.target}라면 이 상황에서 어떻게 하시겠어요?`,
        '전개: 문제 상황을 짧게 보여 주기',
        '해결: 내가 찾은 방법 한 가지',
        '마무리: 다음 편을 기대하게 하는 한 줄',
      ]),
      branch('result_first', '결과 먼저 보여 주기', '완성된 결과를 먼저 보여 주고 과정을 되짚는 구성', ['결과 장면 먼저', '과정 핵심 세 컷', '따라 하기 한 줄'], [
        '첫 장면: 완성된 결과를 먼저 보여 주기',
        '전개: 그 결과까지 간 과정 세 단계',
        '포인트: 가장 중요했던 한 가지',
        '마무리: 직접 해 보라는 한 줄',
      ]),
      branch('contrast_hook', '전후 비교', '바뀌기 전과 후를 나란히 보여 주는 구성', ['바뀌기 전 장면', '바뀐 계기 한 줄', '바뀐 뒤 장면'], [
        '첫 장면: 바뀌기 전 모습',
        '전환: 무엇이 달라지게 했는지 한 줄',
        '결과: 바뀐 뒤 모습',
        `마무리: ${ph.target}에게 건네는 한 마디`,
      ]),
    ],
  }),
  template({
    template_id: 'notice_post_draft',
    intent_enum: 'writing_shortform',
    title: '공지와 안내문 1장 초안',
    reason_line: '읽는 사람이 바로 이해할 수 있는 간결한 글쓰기 선호를 반영했습니다.',
    done_criteria: '핵심 안내와 일정, 문의 방법을 빠짐없이 담은 안내문 1통을 완성합니다.',
    estimated_time_min: 10,
    slot_keys: ['deliverable_style', 'draft_format', 'recurring_tasks', 'answer_structure'],
    keywords: /공지|안내문|안내|게시|알림/iu,
    branches: [
      branch('essential_three', '핵심 세 줄', '무엇을, 언제, 어디로 문의하는지 세 줄로 담은 안내', ['무엇을 알리는지 한 줄', '일정 한 줄', '문의 방법 한 줄'], [
        `${ph.target} 여러분께 안내드립니다.`,
        '안내 내용: 이번에 바뀌거나 새로 시작하는 일',
        `일정: ${ph.date}`,
        '문의: 궁금한 점은 담당 창구로 연락해 주세요.',
      ]),
      branch('change_notice', '변경 안내', '무엇이 어떻게 바뀌는지 전후를 나눠 알리는 안내', ['바뀌기 전 내용', '바뀐 뒤 내용', '적용 날짜'], [
        `${ph.target} 여러분께 변경 사항을 안내드립니다.`,
        '기존: 지금까지의 방식',
        `변경: ${ph.date}부터 적용되는 새 방식`,
        '불편을 드려 죄송하며, 문의는 담당 창구로 부탁드립니다.',
      ]),
      branch('friendly_post', '친근한 게시글', '부드러운 말투로 쉽게 읽히는 게시글', ['인사 한 줄', '안내 내용 풀어 쓰기', '마무리 인사'], [
        `안녕하세요, ${ph.target} 여러분.`,
        `${ph.date}에 있을 소식을 미리 알려 드리려고 합니다.`,
        '자세한 내용은 아래를 확인해 주시고, 궁금한 점은 언제든 물어봐 주세요.',
        '늘 함께해 주셔서 감사합니다.',
      ]),
    ],
  }),
  template({
    template_id: 'intro_three_lines',
    intent_enum: 'writing_shortform',
    title: '내 일 3줄 소개문 다듬기',
    reason_line: '전달하고 싶은 핵심 가치와 말투 선호를 바탕으로 준비했습니다.',
    done_criteria: '누구에게 어떤 도움을 주는지 한눈에 읽히는 3줄 소개문을 완성합니다.',
    estimated_time_min: 10,
    slot_keys: ['industry', 'customer_segment', 'reference_tone', 'recurring_tasks'],
    keywords: /소개|프로필|자기소개|브랜드|한\s*줄/iu,
    branches: [
      branch('who_what_why', '누구에게 무엇을', '돕는 대상과 하는 일, 이유를 차례로 담은 소개', ['돕는 대상 한 줄', '하는 일 한 줄', '이 일을 하는 이유 한 줄'], [
        `${ph.target}을 돕습니다.`,
        '제가 하는 일은 그분들의 가장 번거로운 일을 덜어 드리는 것입니다.',
        '더 많은 시간을 중요한 일에 쓰시도록 돕고 싶습니다.',
      ]),
      branch('result_proof', '결과 중심', '고객이 얻는 결과를 앞세운 소개', ['고객이 얻는 결과 한 줄', '일하는 방식 한 줄', '함께하자는 한 줄'], [
        `${ph.target}이 원하는 결과를 함께 만듭니다.`,
        '처음부터 끝까지 같은 사람이 책임지고 챙깁니다.',
        '편하게 먼저 이야기 걸어 주세요.',
      ]),
      branch('story_line', '이야기형', '이 일을 시작한 계기로 여는 소개', ['시작한 계기 한 줄', '지금 하는 일 한 줄', '앞으로의 약속 한 줄'], [
        '제가 겪었던 불편함에서 이 일을 시작했습니다.',
        `지금은 ${ph.target}의 같은 고민을 함께 풀고 있습니다.`,
        '한 분 한 분에게 맞춘 방법을 계속 찾아가겠습니다.',
      ]),
    ],
  }),
  template({
    template_id: 'topik_weak_review',
    intent_enum: 'study',
    title: '취약 문법과 표현 10분 복습표',
    reason_line: '학습 목표와 자주 헷갈리는 영역을 바탕으로 짧은 복습표를 준비했습니다.',
    done_criteria: '핵심 표현 3개와 짧은 예문 복습을 10분 안에 마칩니다.',
    estimated_time_min: 10,
    slot_keys: ['target_exam', 'weak_area', 'current_level', 'review_rhythm'],
    keywords: /토픽|topik|문법|표현|한국어|복습|시험/iu,
    branches: [
      branch('grammar_focus', '문법 집중', '헷갈리는 문법 세 가지를 예문으로 다시 익히는 복습', ['헷갈리는 문법 세 가지 고르기', '문법마다 예문 한 줄 쓰기', '소리 내어 읽기'], [
        '표현 1: 헷갈리는 문법 하나와 예문 한 줄',
        '표현 2: 헷갈리는 문법 하나와 예문 한 줄',
        '표현 3: 헷갈리는 문법 하나와 예문 한 줄',
        `다음 복습: ${ph.date}`,
      ]),
      branch('expression_focus', '표현 집중', '자주 쓰는 표현 세 가지를 상황 속에서 익히는 복습', ['자주 쓰는 표현 세 가지 고르기', '쓰이는 상황 떠올리기', '짧은 대화문 만들기'], [
        '표현 1: 자주 쓰는 표현과 쓰이는 상황',
        '표현 2: 자주 쓰는 표현과 쓰이는 상황',
        '표현 3: 자주 쓰는 표현과 쓰이는 상황',
        `대화 상대 가정: ${ph.target}`,
      ]),
      branch('mistake_note', '틀린 문제 되짚기', '최근 틀린 문제에서 표현 세 가지를 뽑아 되짚는 복습', ['최근 틀린 문제 다시 보기', '헷갈린 표현 세 가지 뽑기', '바른 예문으로 고쳐 쓰기'], [
        '틀린 표현 1: 바른 예문으로 고쳐 쓰기',
        '틀린 표현 2: 바른 예문으로 고쳐 쓰기',
        '틀린 표현 3: 바른 예문으로 고쳐 쓰기',
        `다시 풀어 볼 날짜: ${ph.date}`,
      ]),
    ],
  }),
  template({
    template_id: 'study_session_plan',
    intent_enum: 'study',
    title: '오늘 20분 학습 순서표',
    reason_line: '선호하는 학습 시간대와 복습 리듬에 맞춰 오늘 순서를 잡았습니다.',
    done_criteria: '복습, 핵심 연습, 마무리 점검까지 20분 분량 계획을 확정합니다.',
    estimated_time_min: 20,
    slot_keys: ['study_window', 'review_rhythm', 'target_exam', 'time_budget', 'explanation_style'],
    keywords: /공부|학습|복습|시간표|계획|진도/iu,
    branches: [
      branch('review_heavy', '복습 위주', '지난 내용을 탄탄히 다지는 순서', ['지난 내용 복습', '핵심 연습 한 가지', '마무리 점검'], [
        '처음: 지난번 배운 내용 다시 보기',
        '가운데: 가장 헷갈린 부분 연습',
        '마지막: 오늘 익힌 것 한 줄로 정리',
      ]),
      branch('new_topic', '새 진도 위주', '새 내용을 익히고 짧게 확인하는 순서', ['짧은 복습', '새 내용 익히기', '확인 문제 풀기'], [
        '처음: 짧은 복습으로 몸풀기',
        '가운데: 새 내용 하나 익히기',
        '마지막: 확인 문제로 점검',
      ]),
      branch('exam_drill', '시험 대비', '시험 형식에 맞춰 문제를 풀어 보는 순서', ['시험 유형 하나 고르기', '시간 재고 문제 풀기', '틀린 문제 되짚기'], [
        '처음: 오늘 연습할 시험 유형 고르기',
        '가운데: 시간 재고 문제 풀기',
        `마지막: 틀린 문제 정리, 시험일 ${ph.date}`,
      ]),
    ],
  }),
  template({
    template_id: 'daily_routine_reset',
    intent_enum: 'routine_life',
    title: '오늘 10분 가벼운 생활 루틴 재시작',
    reason_line: '저장하신 생활 리듬과 안전 제외 범위를 지켜 부담 없는 시작안을 준비했습니다.',
    done_criteria: '무리 없는 10분 실행 항목 1가지를 골라 오늘 바로 시작합니다.',
    estimated_time_min: 10,
    slot_keys: ['routine_time_window', 'weekly_target', 'drop_trigger', 'motivation_cue', 'daily_interest', 'recurring_tasks'],
    keywords: /루틴|생활|아침|저녁|기상|습관|정리/iu,
    branches: [
      branch('tidy_space', '주변 정리', '눈에 보이는 공간 한 곳을 정리하며 시작하기', ['정리할 곳 한 곳 고르기', '필요 없는 것 치우기', '정리 끝난 모습 확인'], [
        '오늘 할 일: 책상이나 가방 한 곳 정리',
        '시작 시각: 하루 중 편한 때',
        '끝나면: 정리된 모습을 한 번 바라보기',
      ]),
      branch('plan_tomorrow', '내일 준비', '내일 할 일을 미리 적어 두며 리듬을 되찾기', ['내일 할 일 세 가지 적기', '가장 먼저 할 일 표시', '준비물 챙기기'], [
        '오늘 할 일: 내일 할 일 세 가지 적기',
        '가장 먼저 할 일에 표시하기',
        `내일 꼭 챙길 것: ${ph.target} 관련 준비물`,
      ]),
      branch('quiet_break', '잠깐 쉬어 가기', '좋아하는 일로 짧게 기분을 바꾸며 시작하기', ['좋아하는 노래나 글 하나 고르기', '조용히 즐기기', '오늘 기분 한 줄 적기'], [
        '오늘 할 일: 좋아하는 노래나 글 하나 즐기기',
        '즐긴 뒤: 오늘 기분을 한 줄로 적기',
        `다음에 이어 갈 날: ${ph.date}`,
      ]),
    ],
  }),
]);

const CATALOG_BY_ID = new Map(PUBLIC_DEMAND_CATALOG.map(t => [t.template_id, t]));

export function getCatalystTemplate(templateId) {
  return CATALOG_BY_ID.get(templateId) || null;
}

const toMs = value => {
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : null;
};

export function isCatalystGuarded(state) {
  // CB4: state가 비어 있으면 fail-closed로 보호 잠금 판정한다
  if (!state || typeof state !== 'object') return true;
  return !!(state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm);
}

// ── 금지선 핵심어 추출(원문은 비교에만 쓰고 어떤 출력에도 싣지 않는다) ──
const FORBID_STOPWORDS = new Set([
  '먼저', '꺼내지', '꺼내', '말아', '말아줘', '말고', '마세요', '마', '하지', '하지마', '제안', '제안하지', '금지', '절대', '절대로', '이야기', '얘기',
  '주제', '대화', '관련', '싫어', '싫어요', '않기', '하기', '하는', '마라', '줘', '주세요', '앞으로', '다시', '다시는', '묻지', '물어보지', '언급',
  '언급하지', '내용', '것', '거', '추천', '추천하지', '하지말', '않게', '않도록', '해줘', '해주세요', '나에게', '저에게', '제게', '나한테',
  '나', '내', '저', '제', '우리', '나는', '내가', '저는', '제가', '우리는', '우리가', '요즘', '최근', '대한', '대해', '대해서', '관한', '관해', '관해서',
  '그냥', '정말', '진짜', '너무', '계속', '자꾸', '전혀', '아예', '전엔', '전에', '말하기', '이', '그', '저',
  '너', '이것', '그것', '저것', '이거', '그거', '저거',
  // srv5 CB4 · srv6 B2/CB1/GB3: 영문 기본 불용어와 축약 잔여 1글자 조각은 금지 핵심어에서 제외해 일반 문장 오차단을 막는다
  'a', 'i', 's', 't', 'm', 'd', 'r', 'l', 'v', 'e', 'o', 'u', 'n',
  'to', 'me', 'my', 'of', 'in', 'on', 'at', 'is', 'be', 'do', 'it', 'or', 'an', 'as', 'by', 'no', 'so', 'up', 'we', 'he', 'us', 'am',
  'don', 'dont', 'can', 'cant', 'won', 'wont', 'doesn', 'doesnt', 'didn', 'didnt', 'isn', 'isnt', 'aren', 'arent',
  'wasn', 'wasnt', 'weren', 'werent', 'haven', 'havent', 'hasn', 'hasnt', 'hadn', 'hadnt', 'wouldn', 'wouldnt', 'shouldn', 'shouldnt', 'couldn', 'couldnt',
  'about', 'talk', 'the', 'and', 'for', 'are', 'not', 'you', 'with', 'this', 'that', 'from', 'never', 'mention', 'ask', 'topic', 'please', 'want',
]);
// B4: 한국어 접속·복합 보조사(이나/나/에는/에도/와는/과는)까지 벗겨 금지선 핵심어 누락을 막는다
const PARTICLE_TAIL_RE = /(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)$/u;
// srv5 GB4 · B1 · srv6-r2 CA3/GA10: 3글자 이상 차단 주제 잎('고양이', '이야기')의 끝 '이/가'를 보존하면서 복합 보조사('이나' 포함)를 정확히 벗긴다
// srv9 B-1: 복합 보조사('로는' · '만은' · '에서도' · '과도')는 끝 조사부터 한 겹씩 벗겨 '결과는' · '불만은'의 명사 끝 글자를 지킨다
const TOPIC_LEAF_LONG_PARTICLE_RE = /(?:이라도|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|조차|마저|밖에|(?<!^(?:[안못잘말일더덜]|좋아))하고)$/u;
// srv9 B-1: '선호도' · '고객만족도' · '산책로'처럼 끝 글자까지가 명사인 낱말은 자르지 않는다('선호'로 잘리면 추천 이유 문구를 오차단한다)
const SUFFIX_NOUN_RE = /(?:(?:선호|만족|완성|난이|인지|신뢰|중요|참여|충성|집중|숙련|지지|친밀|이해|기여|정확|호감|우선순위|가계|설계|조감|구성|관계|제주|울릉)도|(?:산책|진입|등산|탈출|교차)로)$/u;
// srv6-r2 CA8/GA11: 대문자 약어 예외는 일반 영문 불용어/축약어(DON, TALK, TO, ME, ABOUT)를 배제하고 명시적 2글자 기술·업무 약어만 대소문자 구분 보존한다
const EXPLICIT_UPPER_ACRONYMS = new Set(['IT', 'AI', 'HR', 'PR', 'QA', 'UI', 'UX', 'VR', 'AR', 'DB', 'OS', 'IP', 'ML', 'DL', 'BI', 'PM', 'CS', 'IR']);
const SINGLE_CHAR_PARTICLE_TAIL = '(?:으로는|에서는|에게는|이라도|까지는|에는|에도|와는|과는|으로|에서|에게|한테|까지|부터|처럼|보다|이랑|이나|은|는|이|가|을|를|에|도|만|의|로|와|과|랑|나)?';
// srv6 GB2: 끝 글자가 '이/가/리/기' 등인 3글자 이상 보통명사는 조사 탈락 대상에서 보호한다('고양이' -> '고양' 오훼손 차단)
const LONG_PRESERVE_NOUNS = new Set([
  '고양이', '거북이', '떡볶이', '부엉이', '어린이', '올챙이', '지렁이', '달팽이', '풍뎅이', '반딧불이',
  '호랑이', '코끼리', '원숭이', '강아지', '송아지', '망아지', '개구리', '메뚜기', '비둘기', '까마귀',
  '동아리', '이야기', '목걸이', '귀걸이', '손잡이', '길잡이', '앞잡이', '일자리', '잠자리', '먹거리', '볼거리', '놀거리',
]);
// srv3 GB4 · srv5 CB3 · B1 · srv6 CB2: 끝 글자가 '도/만/이/가'인 2글자 보통명사는 1글자로 자르지 않는다('저도'는 대명사+보조사로 쓰여 제외)
const TWO_CHAR_PRESERVE_NOUNS = new Set([
  '포도', '지도', '온도', '속도', '강도', '정도', '각도', '제도', '태도', '의도', '용도', '기도', '파도', '보도', '인도',
  '검도', '유도', '당도', '염도', '농도', '순도', '탁도', '점도', '조도', '휘도', '경도', '위도', '고도', '중도',
  '한도', '연도', '년도', '별도', '편도', '수도', '철도', '심도', '진도', '빈도', '척도', '측도', '구도', '추도', '애도',
  '선도', '주도', '과도', '도도', '매도', '습도', '밀도', '명도', '채도', '효도', '외도', '여가', '휴가', '국가', '평가', '물가', '주가', '유가',
  '단가', '원가', '정가', '특가', '시가', '대가', '작가', '화가', '추가', '참가', '허가', '불가', '전가', '생가', '처가',
  '고가', '저가', '반가', '호가', '인가', '민가', '농가', '상가', '종가', '본가', '분가', '외가', '친가', '요가', '나이',
  '아이', '차이', '사이', '종이', '놀이', '높이', '깊이', '넓이', '길이', '풀이', '구이', '오이', '불만', '비만', '자만',
  '교만', '거만', '고만', '오만', '원만', '미만', '대만', '낭만', '기만', '충만', '야만', '천만', '백만', '일만', '수만',
  // srv8 GB4: 끝 글자가 '의/로/와/과/랑'으로 끝나 조사로 오인되기 쉬운 2글자 보통명사('회의' · '도로' · '결과' · '사랑')도 보존한다
  '회의', '논의', '주의', '의의', '정의', '동의', '합의', '편의', '예의', '강의', '건의', '결의', '민의', '협의', '문의',
  '질의', '모의', '신의', '호의', '적의', '선의', '악의', '성의', '경의', '사의', '축의', '부의', '내의', '하의', '상의',
  '탈의', '수의', '한의', '창의', '대의', '본의', '고의', '임의', '유의', '열의', '발의', '용의', '불의', '단의', '반의',
  '도로', '미로', '기로', '가로', '세로', '수로', '회로', '활로', '철로', '과로', '피로', '대로', '노로', '어로', '해로',
  '결과', '학과', '성과', '일과', '통과', '문과', '공과', '전과', '견과', '한과', '약과', '낙과', '청과', '본과', '정과',
  '기와', '사랑', '파랑', '노랑', '자랑', '가랑',
  '제로', '유로', '제의', '이의', '안과', '안도', '분과', '산과', '실과', '백과', '경과', '분만',
]);

export function extractForbiddenKeywords(state) {
  const raws = [];
  for (const line of Array.isArray(state?.forbidden_lines) ? state.forbidden_lines : []) {
    if (line && typeof line.text === 'string') raws.push(line.text);
    else if (typeof line === 'string') raws.push(line);
  }
  const coreForbid = state?.universal_core?.forbid_list;
  if (coreForbid && typeof coreForbid.value === 'string') raws.push(coreForbid.value);
  else if (Array.isArray(coreForbid)) for (const v of coreForbid) if (typeof v === 'string') raws.push(v);
  const blocked = state?.blocked_topics;
  const topicPaths = Array.isArray(blocked) ? blocked : Object.keys(blocked && typeof blocked === 'object' ? blocked : {});
  const topicLeaves = [];
  for (const tp of topicPaths) {
    const pathText = typeof tp === 'string' ? tp : tp?.topic_path;
    // B1 · CB1 · srv4 GB5: 3단 주제 경로는 마지막 잎(소분류)만 쓰되, 다단어 잎('출근 시간')은 모든 핵심어가 함께 나올 때만 차단하는 AND 구절 그룹으로 보존한다
    if (typeof pathText === 'string') {
      const leaf = pathText.split('>').pop()?.trim();
      if (leaf) topicLeaves.push(leaf);
    }
  }
  const isHangul = ch => { const cp = ch ? ch.codePointAt(0) : 0; return cp >= 0xAC00 && cp <= 0xD7A3; };
  const hasBatchim = ch => { const cp = ch ? ch.codePointAt(0) : 0; return cp >= 0xAC00 && cp <= 0xD7A3 && ((cp - 0xAC00) % 28) !== 0; };
  const isWholeNoun = w => LONG_PRESERVE_NOUNS.has(w) || TWO_CHAR_PRESERVE_NOUNS.has(w) || SUFFIX_NOUN_RE.test(w);
  const analyzeToken = (rawTok, { preserveTopicLeaf = false, isUpperAcronym = false } = {}) => {
    const kw = [];
    const sk = [];
    const rawStr = String(rawTok || '');
    const explicitAcronym = isUpperAcronym && EXPLICIT_UPPER_ACRONYMS.has(rawStr);
    const tok = rawStr.toLowerCase();
    if (!tok) return { kw, sk };
    if (explicitAcronym) {
      kw.push(rawStr);
      return { kw, sk };
    }
    if (FORBID_STOPWORDS.has(tok)) return { kw, sk };
    const chars = [...tok];
    let word = tok;
    if (chars.length === 2) {
      // CB1 · srv3 GB4 · srv5 CB3 · srv6 CB2/GB4: TWO_CHAR_PRESERVE_NOUNS는 불용어+조사 판정보다 먼저 보존한다
      if (!TWO_CHAR_PRESERVE_NOUNS.has(tok)) {
        const prev = chars[0];
        const last = chars[1];
        if (isHangul(prev)) {
          const b = hasBatchim(prev);
          // srv8 GB4: '돈에' · '돈의' · '돈과' · '차로' · '차와' · '차랑'처럼 받침 호응이 맞는 끝 조사(에/의/로/와/과/랑)도 떼어 1글자 핵심어로 만든다
          const rieulBatchim = b && ((prev.codePointAt(0) - 0xAC00) % 28) === 8;
          const isCoreParticle = (b && (last === '은' || last === '을')) || (!b && (last === '는' || last === '를'));
          const isExtraParticle = last === '도' || last === '만' || (b && last === '이') || (!b && last === '가')
            || last === '에' || last === '의'
            || (!b && (last === '와' || last === '랑')) || (b && last === '과')
            || ((!b || rieulBatchim) && last === '로');
          const isStopParticle = FORBID_STOPWORDS.has(prev) && (isCoreParticle || isExtraParticle);
          if (isStopParticle) return { kw, sk };
          if ((isCoreParticle || isExtraParticle) && !FORBID_STOPWORDS.has(prev)) {
            if (isExtraParticle && !FORBID_STOPWORDS.has(tok)) sk.push(tok);
            word = prev;
          }
        }
      }
    } else if (chars.length >= 3) {
      let stem = tok;
      if (isWholeNoun(tok)) {
        stem = tok;
      } else if (preserveTopicLeaf) {
        // srv5 GB4 · B1: 차단 주제 잎('고양이' 등)은 2음절 이상 명확한 조사나 받침 호응이 맞는 은/는/을/를/에/도/만만 떼어 명사 끝 '이/가'를 보존한다
        if (TOPIC_LEAF_LONG_PARTICLE_RE.test(tok)) {
          stem = tok.replace(TOPIC_LEAF_LONG_PARTICLE_RE, '');
        } else {
          const prev = chars[chars.length - 2];
          const last = chars[chars.length - 1];
          if (isHangul(prev)) {
            const b = hasBatchim(prev);
            if ((b && (last === '은' || last === '을' || last === '과'))
              || (!b && (last === '는' || last === '를' || last === '와'))
              || last === '에' || last === '도' || last === '만') {
              stem = chars.slice(0, -1).join('');
            }
          }
        }
      } else {
        if (TOPIC_LEAF_LONG_PARTICLE_RE.test(tok)) {
          stem = tok.replace(TOPIC_LEAF_LONG_PARTICLE_RE, '');
        } else {
          const prev = chars[chars.length - 2];
          const last = chars[chars.length - 1];
          if (isHangul(prev)) {
            const b = hasBatchim(prev);
            if ((b && (last === '은' || last === '을' || last === '이' || last === '과'))
              || (!b && (last === '는' || last === '를' || last === '가' || last === '와'))
              || last === '에' || last === '도' || last === '만' || last === '의' || last === '로' || last === '랑' || last === '나') {
              stem = chars.slice(0, -1).join('');
            }
          } else {
            stem = tok.replace(PARTICLE_TAIL_RE, '');
          }
        }
      }
      // srv9 B-1: 남은 어간 끝에 겹친 조사('회의만' · '고객과' · '회의에서')를 더 벗긴다
      for (let outer = tok.slice(stem.length); /^(?:은|는|도|만|을|이|의|으로|까지|부터|조차|마저|밖에|하고)$/u.test(outer) && !FORBID_STOPWORDS.has(stem) && !isWholeNoun(stem);) {
        const m = TOPIC_LEAF_LONG_PARTICLE_RE.exec(stem) || (/^(?:은|는|도|만|을|이|의)$/u.test(outer) ? /[만에로와과랑]$/u : /만$/u).exec(stem);
        if (!m || m.index === 0) break;
        const prev = stem[m.index - 1];
        const b = hasBatchim(prev);
        if (isHangul(prev) && (m[0] === '과' ? !b : (/^[와랑]$/u.test(m[0]) ? b : m[0] === '로' && b && (prev.codePointAt(0) - 0xAC00) % 28 !== 8))) break;
        outer = m[0];
        stem = stem.slice(0, m.index);
      }
      if ([...stem].length >= 1) {
        if (FORBID_STOPWORDS.has(stem)) return { kw, sk };
        word = stem;
      }
    }
    if (FORBID_STOPWORDS.has(word)) return { kw, sk };
    if ([...word].length >= 2) kw.push(word);
    else if ([...word].length === 1 && /\p{L}/u.test(word)) sk.push(word);
    return { kw, sk };
  };
  // srv6 B2 · GB3 · GB4 · CB1 · srv6-r2 GA11: 영문 부정 축약형('DON\'T', 'can\'t')은 아예 소문자 합체('dont')로 정규화해 불용어 처리하고, 소유격 잔여 조각을 제거한다
  const splitRawTokens = line => String(line)
    .normalize('NFKC')
    .replace(/\b([A-Za-z]+)n['’]t\b/giu, (_, base) => `${base.toLowerCase()}nt`)
    .replace(/(?<=[A-Za-z])['’](?:s|t|m|d|ll|re|ve)(?![A-Za-z])/giu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  // srv9 GB9: 'IT는'처럼 대문자 약어에 한글 조사가 붙으면 조사를 떼고 약어로 본다
  const splitAcronym = rawTok => /^([A-Z]{2,6})(?:에서|으로|은|는|이|가|을|를|도|만|에|로|와|과|랑)$/u.exec(rawTok)?.[1] || rawTok;
  const tokenizeLine = line => {
    const kw = [];
    const sk = [];
    const rawToks = splitRawTokens(line).map(splitAcronym);
    for (const rawTok of rawToks) {
      const isUpperAcronym = /^[A-Z]{2,6}$/.test(rawTok);
      const r = analyzeToken(rawTok, { isUpperAcronym });
      kw.push(...r.kw);
      sk.push(...r.sk);
    }
    return { kw, sk, rawTokCount: rawToks.length };
  };
  const keywords = new Set();
  const singleKeywords = new Set();
  const phraseGroups = [];
  const keptRaws = [];
  for (const raw of raws) {
    const { kw, sk, rawTokCount } = tokenizeLine(raw);
    for (const k of kw) keywords.add(k);
    for (const s of sk) singleKeywords.add(s);
    // srv6 B3: 1글자+조사(sk 전용)나 불용어 전용('나는'·'제가') 원문은 경계 없는 raw_lines 부분 문자열 폴백에 넣지 않는다
    if (kw.length > 0 || rawTokCount === 0) keptRaws.push(raw);
  }
  const singleLeafRaws = [];
  for (const leaf of topicLeaves) {
    // srv5 B1 · GB4 · CB2 · srv6 B3 · GB4: 차단 주제 잎을 어절 단위로 분석하고, 이미 keywords/single_keywords로 분류되거나 불용어만 남은 잎은 raw_lines 부분 문자열 폴백에 넣지 않는다
    const rawToks = splitRawTokens(leaf).map(splitAcronym);
    const wordAlts = [];
    for (const rawTok of rawToks) {
      const isUpperAcronym = /^[A-Z]{2,6}$/.test(rawTok);
      const r = analyzeToken(rawTok, { preserveTopicLeaf: true, isUpperAcronym });
      const alts = [...new Set([...r.kw, ...r.sk])];
      if (alts.length) wordAlts.push({ kw: r.kw, sk: r.sk, alts });
    }
    if (wordAlts.length >= 2) {
      phraseGroups.push(wordAlts.map(w => (w.alts.length === 1 ? w.alts[0] : w.alts)));
    } else if (wordAlts.length === 1) {
      for (const k of wordAlts[0].kw) keywords.add(k);
      for (const s of wordAlts[0].sk) singleKeywords.add(s);
    } else if (rawToks.length === 0) {
      singleLeafRaws.push(leaf);
    }
  }
  return {
    keywords: [...keywords],
    single_keywords: [...singleKeywords],
    phrase_groups: phraseGroups,
    raw_lines: [...keptRaws, ...singleLeafRaws].map(r => String(r).normalize('NFKC').trim()).filter(Boolean),
  };
}

function templateCorpus(t) {
  return [
    t.title,
    t.reason_line,
    t.done_criteria,
    ...t.branches.flatMap(b => [b.label, b.summary, ...b.steps, ...b.draft]),
    t.keywords.source,
  ].join(' ').normalize('NFKC').toLowerCase();
}

const ASCII_WORD_RE = /^[a-z0-9]+$/i;
const hitsForbidden = (text, forbid) => {
  const rawNorm = String(text ?? '').normalize('NFKC');
  const norm = rawNorm.toLowerCase();
  if (!norm) return false;
  // GB3 · CB2 · GD10 · GE7 · GB8 · srv3 GB5 · srv5 CB4 · srv6-r2 CA8: 한 글자 금지 주제는 경계+조사, 대문자 전용 약어('IT')는 대문자 단어 경계, 일반 영문 키워드는 영숫자 단어 경계로 매칭한다
  const hitSingle = ch => {
    const escaped = String(ch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[\\s,.!?("'\\u201C\\u201D\\u2018\\u2019·•\\[<「『/:-])${escaped}${SINGLE_CHAR_PARTICLE_TAIL}(?=$|[\\s,.!?)"'\\u201C\\u201D\\u2018\\u2019·•\\]>」』/:-])`, 'iu').test(norm);
  };
  const hitWord = tok => {
    const rawTok = String(tok ?? '').normalize('NFKC');
    if (!rawTok) return false;
    if (EXPLICIT_UPPER_ACRONYMS.has(rawTok)) {
      const esc = rawTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`).test(rawNorm);
    }
    const t = rawTok.toLowerCase();
    if ([...t].length === 1) return hitSingle(t);
    if (ASCII_WORD_RE.test(t)) {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, 'i').test(norm);
    }
    if (/^[가-힣]+$/u.test(t)) {
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![가-힣])${esc}`, 'u').test(norm);
    }
    return norm.includes(t);
  };
  const hitPhraseItem = item => (Array.isArray(item) ? item.some(hitWord) : hitWord(item));
  if (forbid.keywords.some(hitWord)) return true;
  if (Array.isArray(forbid.single_keywords) && forbid.single_keywords.some(hitSingle)) return true;
  // srv4 GB5 · srv5 B1: 다단어 차단 주제('출근 시간' · '주말 여가')는 각 어절(어절 내 대안은 OR)이 모두 동시에 나타날 때만 차단한다
  if (Array.isArray(forbid.phrase_groups) && forbid.phrase_groups.some(group =>
    Array.isArray(group) && group.length > 0 && group.every(hitPhraseItem))) {
    return true;
  }
  return forbid.raw_lines.some(r => r.length >= 2 && (ASCII_WORD_RE.test(r) || /^[가-힣]+$/u.test(r) ? hitWord(r) : norm.includes(r.toLowerCase())));
};

function collectEvidence(state) {
  const out = [];
  const core = state?.universal_core && typeof state.universal_core === 'object' ? state.universal_core : {};
  for (const [slotKey, entry] of Object.entries(core)) {
    if (!entry || typeof entry !== 'object' || slotKey === 'forbid_list') continue;
    if (typeof entry.value !== 'string' || !entry.value.trim()) continue;
    if (entry.status && entry.status !== 'confirmed') continue;
    out.push({ slot_key: slotKey, value: entry.value, event_id: entry.event_id || null, sensitivity_tag: entry.sensitivity_tag || null, guide_domain: null });
  }
  const overlays = state?.domain_overlays && typeof state.domain_overlays === 'object' ? state.domain_overlays : {};
  for (const [gd, bucket] of Object.entries(overlays)) {
    if (!bucket || typeof bucket !== 'object' || gd === 'relation_values') continue;
    for (const [slotKey, entry] of Object.entries(bucket)) {
      if (!entry || typeof entry.value !== 'string' || !entry.value.trim()) continue;
      if (entry.status && entry.status !== 'confirmed') continue;
      out.push({ slot_key: slotKey, value: entry.value, event_id: entry.event_id || null, sensitivity_tag: entry.sensitivity_tag || null, guide_domain: gd });
    }
  }
  return out;
}

export function isProposalBlockedByForbid(proposal, state) {
  if (!proposal || !state || typeof state !== 'object') return false;
  const forbid = extractForbiddenKeywords(state);
  if (!forbid.keywords.length && !forbid.single_keywords?.length && !forbid.phrase_groups?.length && !forbid.raw_lines.length) return false;
  const t = getCatalystTemplate(proposal.template_id);
  if (hitsForbidden(proposal.title || '', forbid)) return true;
  if (t && hitsForbidden(templateCorpus(t), forbid)) return true;
  // srv8 GB5: 생성 때 동적으로 붙인 근거 표시('실제 사용 기록' · 선언 칸 이름)와 저장된 이유 문장도 기존 제안 재검사에 넣는다
  if (typeof proposal.reason_line === 'string' && hitsForbidden(proposal.reason_line, forbid)) return true;
  if (proposalBasisHitsForbid(proposal.reason_basis, forbid)) return true;
  // srv9 GC10: 저장된 갈래 문구도 다시 검사한다
  if (Array.isArray(proposal.branches) && proposal.branches.some(b => b && typeof b === 'object'
    && [b.label, b.summary, ...(Array.isArray(b.steps) ? b.steps : []), ...(Array.isArray(b.draft) ? b.draft : [])]
      .some(x => typeof x === 'string' && x.trim() && hitsForbidden(x, forbid)))) return true;
  return false;
}

const proposalBasisHitsForbid = (basis, forbid) => (Array.isArray(basis) ? basis : (typeof basis === 'string' ? [basis] : []))
  .some(label => typeof label === 'string' && label.trim() && hitsForbidden(label, forbid));

/**
 * GC19 · GB1 · GE5: 수정된 초안 본문 · 제목 등 임의 문장이 현재 금지선 · 차단 주제에 걸리는지 검사한다.
 * 시스템 고정 안전 고지(CATALYST_TEXT.catalystHumanNotice)의 '새 결제' 문구는 사용자 초안 본문 판정에서 제외한다.
 */
export function isTextBlockedByForbid(text, state) {
  if (!text || !state || typeof state !== 'object') return false;
  const forbid = extractForbiddenKeywords(state);
  if (!forbid.keywords.length && !forbid.single_keywords?.length && !forbid.phrase_groups?.length && !forbid.raw_lines.length) return false;
  const userPortion = String(text).replaceAll(CATALYST_TEXT.catalystHumanNotice, ' ').trim();
  if (!userPortion) return false;
  return hitsForbidden(userPortion, forbid);
}

/**
 * 최근 7일(rolling) 제안 수. 기각 · 사용 완료 · 삭제된 제안 시각까지 모두 호출 시점 now 기준으로 센다(A2 · GA7).
 */
export function countRecentCatalystProposals(state, now = new Date().toISOString()) {
  if (state && typeof state === 'object' && 'state' in state && !('catalyst' in state)) {
    now = state.now ?? now;
    state = state.state;
  }
  const nowMs = toMs(now) ?? Date.now();
  const inWindow = ts => ts !== null && ts > nowMs - CATALYST_WINDOW_MS && ts <= nowMs + 60_000;
  const proposals = Array.isArray(state?.catalyst?.proposals) ? state.catalyst.proposals : null;
  const recent = proposals ? proposals.filter(p => inWindow(toMs(p?.proposed_at))) : [];
  const template_ids = [...new Set(recent.map(p => p.template_id).filter(Boolean))];
  // A2 · GA7: 원장 접기가 보관한 현재 에포크 전체 제안 시각을 호출 시점 now 기준 7일로 실시간 필터링한다
  const timestamps = Array.isArray(state?.catalyst?.weekly_proposed_timestamps) ? state.catalyst.weekly_proposed_timestamps : null;
  if (timestamps) {
    const recentTs = timestamps.filter(t => inWindow(toMs(t))).length;
    return { count: Math.max(recent.length, recentTs), template_ids };
  }
  if (!proposals) {
    const storedRaw = Number(state?.catalyst?.weekly_proposed_count);
    const stored = Number.isFinite(storedRaw) && storedRaw > 0 ? Math.floor(storedRaw) : 0;
    return { count: stored, template_ids: [] };
  }
  return { count: recent.length, template_ids };
}

/**
 * 제안 생성. 반환 제안은 catalyst_proposed 사건 payload로 그대로 쓸 수 있다.
 */
export function generateCatalystProposals({ state, now = new Date().toISOString(), maxCount = 2, idGen = null } = {}) {
  const recent = countRecentCatalystProposals(state, now);
  const weekly_proposed_count = recent.count;
  const remaining_slots = Math.max(0, CATALYST_WEEKLY_CAP - weekly_proposed_count);
  if (!state || typeof state !== 'object' || isCatalystGuarded(state)) {
    return { proposals: [], blocked_reason: 'guarded', weekly_cap_reached: false, weekly_proposed_count, remaining_slots };
  }
  if (remaining_slots === 0) {
    return { proposals: [], blocked_reason: 'weekly_cap', weekly_cap_reached: true, weekly_proposed_count, remaining_slots };
  }
  const limit = Math.min(Math.max(0, Math.floor(Number(maxCount) || 0)), remaining_slots);
  if (limit === 0) {
    return { proposals: [], blocked_reason: null, weekly_cap_reached: false, weekly_proposed_count, remaining_slots };
  }

  const allowedIntents = state.compartment_id === 'company' ? COMPANY_ALLOWED_INTENTS : PACKET_INTENTS;
  const forbid = extractForbiddenKeywords(state);
  const ageStatus = state.age_status || 'unknown';
  const recentTemplates = new Set(recent.template_ids);

  // 근거: 고위험 · 민감 원사실 · 금지선과 겹치는 선언은 매칭에서 뺀다
  const evidence = collectEvidence(state).filter(ev => {
    if (ev.sensitivity_tag === 'sensitive_raw' || ev.sensitivity_tag === 'sensitive_derived' || ev.sensitivity_tag === 'third_party') return false;
    // GA3: NFD 자모 분해 우회를 막도록 NFKC로 정규화한 뒤 검사한다
    const value = String(ev.value).normalize('NFKC');
    if (HEALTH_SENSITIVE_RAW_RE.test(value)) return false;
    if (runDeterministicGate({ text: value, channel: 'in_app', ageStatus }).blocked_high_risk === true) return false;
    if (hitsForbidden(ev.value, forbid)) return false;
    return true;
  });
  const strengths = Array.isArray(state.catalyst?.l4_strengths) ? state.catalyst.l4_strengths : [];

  const scored = [];
  PUBLIC_DEMAND_CATALOG.forEach((t, order) => {
    if (!allowedIntents.includes(t.intent_enum)) return;
    if (recentTemplates.has(t.template_id)) return;
    if (hitsForbidden(templateCorpus(t), forbid)) return;
    let score = 0;
    const sourceIds = [];
    const basis = [];
    for (const ev of evidence) {
      let s = 0;
      if (t.slot_keys.includes(ev.slot_key)) s += 1;
      // srv4 GB6: NFD 자모 분해 한글 선언도 NFKC 정규화 후 템플릿 핵심어에 매칭한다
      if (t.keywords.test(String(ev.value).normalize('NFKC'))) s += 2;
      if (s > 0) {
        score += s;
        if (ev.event_id) sourceIds.push(ev.event_id);
        const label = humanSlotLabel(ev.slot_key);
        if (!basis.includes(label)) basis.push(label);
      }
    }
    for (const st of strengths) {
      if (!st || typeof st !== 'object') continue;
      const ids = Array.isArray(st.evidence_event_ids) ? st.evidence_event_ids.filter(id => typeof id === 'string') : [];
      if (st.template_id === t.template_id) score += 3 + Math.min(3, Number(st.score) || 0);
      else if (st.intent_enum === t.intent_enum) score += 1;
      else continue;
      sourceIds.push(...ids);
      if (!basis.includes('실제 사용 기록')) basis.push('실제 사용 기록');
    }
    const uniqueSources = [...new Set(sourceIds)];
    if (score < 2 || uniqueSources.length === 0) return;
    // srv8 GB5: 동적으로 더한 근거 표시('실제 사용 기록' 등)가 금지선 · 차단 주제에 걸리면 제안하지 않는다
    if (proposalBasisHitsForbid(basis, forbid)) return;
    scored.push({ t, score, order, sourceIds: uniqueSources, basis });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);

  const nowMs = toMs(now) ?? Date.now();
  const proposals = scored.slice(0, limit).map(({ t, score, sourceIds, basis }, i) => ({
    proposal_id: typeof idGen === 'function' ? idGen('catalyst') : `cat-${t.template_id}-${nowMs}-${i}`,
    template_id: t.template_id,
    intent_enum: t.intent_enum,
    title: t.title,
    reason_line: t.reason_line,
    reason_basis: basis,
    source_event_ids: sourceIds,
    branches: t.branches.map(b => ({ branch_id: b.branch_id, label: b.label, summary: b.summary, steps: [...b.steps] })),
    estimated_time_min: t.estimated_time_min,
    estimated_cost_note: t.estimated_cost_note,
    done_criteria: t.done_criteria,
    score,
    proposed_at: now,
    requires_human_action: true,
    human_action_notice: CATALYST_TEXT.catalystHumanNotice,
  }));

  return {
    proposals,
    blocked_reason: proposals.length ? null : 'no_match',
    weekly_cap_reached: false,
    weekly_proposed_count,
    remaining_slots,
  };
}

// ── 선완성 초안 ──
const RULE_MATCHERS = Object.freeze({
  answer_length: [
    { re: /짧|간결|핵심만|요약|(?<![가-힣])한\s*줄(?!글)|단답/u, mode: 'short' },
    // GB5: 탐색 문항 선택지('배경 이유와 실천 팁을 함께 담은 설명형 답변', '근거와 장단점 비교를 포함한 구조화 답변')까지 상세 모드로 정확히 연결한다
    { re: /자세|길게|풀어|구체|상세|차근차근|설명형|이유와\s*(?:실천\s*)?팁|장단점\s*비교|선택지\s*비교|근거와\s*(?:장단점|선택지)/u, mode: 'detailed' },
  ],
  conclusion_order: [
    { re: /결론\s*(?:을|은)?\s*(?:먼저|부터|우선|앞)|두괄|결론\s*우선/u, mode: 'conclusion_first' },
    { re: /결론\s*(?:을|은)?\s*(?:나중|마지막|끝)|미괄/u, mode: 'conclusion_last' },
  ],
  answer_structure: [
    // srv8 GB7: 번호 · 순번 · 단계는 번호 목록, 글머리표 · 불릿만 '-' 글머리 목록으로 나눈다(그 밖의 '목록' · '항목'은 종전대로 번호 목록)
    { re: /번호|순번|단계/u, mode: 'numbered' },
    { re: /글머리|불릿/u, mode: 'bulleted' },
    { re: /목록|항목|표로/u, mode: 'numbered' },
    { re: /문단|서술|줄글|이어서|자연스럽게/u, mode: 'prose' },
  ],
  assertiveness: [
    { re: /단정|확실|분명|딱\s*잘라|명확/u, mode: 'assertive' },
    { re: /부드럽|조심|여지|완곡|열어\s*두/u, mode: 'soft' },
  ],
  decision_style: [
    { re: /빠르|즉시|바로|신속|빨리|만회/u, mode: 'fast' },
    { re: /신중|비교|검토|따져|여유|가볍게|무리하지/u, mode: 'careful' },
  ],
});

// GB16 · GB4 · B9 · CB2 · srv3~srv7: RULE_MATCHERS 어간 전체('목록 없이'·'빼고'·'제외하고' 포함)의 부정 구절을 걷어내고 긍정 선호는 지킨다
const NEGATED_PREF_CLAUSE_RE = /(?:(?:짧|간결하|길|단정하|빠르|신속하|신중하|부드럽|확실하|분명하|자세하|상세하)지\s*(?:않게|않도록|마세요|말고|마)|안\s*(?:짧게|길게|단정)|(?:짧(?:게|은|아|으)?|간결(?:하게|한|히)?|핵심만|요약|(?<![가-힣])한\s*줄(?!글)|단답|자세(?:히|하게|한)?|상세(?:하게|히|한)?|구체(?:적으로|적)?|차근차근|설명형|이유와\s*(?:실천\s*)?팁|장단점\s*비교|선택지\s*비교|근거와\s*(?:장단점|선택지)|길(?:게|고)?|긴|풀어(?:서)?|결론\s*(?:을|은)?\s*(?:먼저|부터|우선|앞|나중|마지막|끝)|두괄(?:식)?|미괄(?:식)?|목록|번호|순번|단계(?:별)?|글머리|항목|불릿|표로|문단|줄글|단정|확실(?:히|하게|한)?|분명(?:히|하게|한)?|명확|딱\s*잘라|빠르(?:게|고)?|빠른|즉시|바로|빨리|신속(?:하게|히|한)?|신중(?:하게|히|한)?|부드럽(?:게|고)?|부드러운|여지|완곡|열어\s*두)(?:(?!고\s)[^,.!?]){0,16}?(?:(?:하지|쓰지|적지|넣지|말하지|답하지|정리하지|설명하지|표현하지|만들지|나누지|풀지|줄이지|늘리지|압축하지|나열하지|짓지|강요하지)\s*(?:말고|말아|마세요|마라|마요|마|않게|않도록)|원하지\s*않|원치\s*않|싫어|별로|안\s*좋아|없이|빼고|제외하고|(?<!지\s*)(?:말고|말아|아니라)))/gu;

// srv8 GB6 · srv8-r2 Q23: 'A(번호 목록 · 번호로 쓰는 등 다어절 포함) 대신(에)/말고 B'에서 B에 다른 선호 낱말이 이어질 때만 A를 걷어낸다.
// '문단으로 대신 써 주세요'처럼 대체 대안이 없는 부사 '대신'은 앞 선호를 지우지 않는다. 부정 구절 제거 뒤에 적용한다
const SUBSTITUTED_PREF_RE = /(대신(?:에)?|말고)(?![가-힣])/u;
const ADVERBIAL_PREF_TAIL_RE = /(?:로|게|히|서)\s*$/u;

function lastPrefIndex(text, matchers) {
  let last = -1;
  for (const { re } of matchers) {
    for (const m of text.matchAll(new RegExp(re.source, 'gu'))) last = Math.max(last, m.index);
  }
  return last;
}

function stripSubstitutedPref(clause, slot) {
  const m = SUBSTITUTED_PREF_RE.exec(clause);
  if (!m) return clause;
  const before = clause.slice(0, m.index);
  const after = clause.slice(m.index + m[0].length);
  const rest = `${m[0]}${stripSubstitutedPref(after, slot)}`;
  const matchers = RULE_MATCHERS[slot];
  const own = matchers.find(x => x.re.test(before));
  if (!own) return `${before}${rest}`;
  // 같은 항목의 다른 선호가 뒤에 오면 그쪽이 본인이 고른 답이다
  const replacedInSlot = matchers.some(x => x.mode !== own.mode && x.re.test(after));
  // 다른 항목의 선호가 뒤에 오면('번호 목록 대신 짧게') '대신' 바로 앞에 놓인 선호만 대체 대상으로 본다
  const adverbial = m[1].startsWith('대신') && ADVERBIAL_PREF_TAIL_RE.test(before);
  const ownLast = lastPrefIndex(before, matchers);
  const nearest = Object.entries(RULE_MATCHERS).every(([s, ms]) => s === slot || lastPrefIndex(before, ms) <= ownLast);
  const replacedByOther = !adverbial && nearest
    && Object.entries(RULE_MATCHERS).some(([s, ms]) => s !== slot && ms.some(x => x.re.test(after)));
  return replacedInSlot || replacedByOther ? ` ${rest}` : `${before}${rest}`;
}

function resolveRuleModes(state) {
  const core = state?.universal_core || {};
  const modes = {};
  for (const [slot, matchers] of Object.entries(RULE_MATCHERS)) {
    const entry = core[slot];
    // B3: 확정(confirmed)된 선언만 선완성 초안 규칙에 적용한다
    if (entry?.status && entry.status !== 'confirmed') continue;
    const value = entry?.value;
    if (typeof value !== 'string' || !value.trim()) continue;
    // GB10 · srv3 CB5: 절 경계('두고/하고/주고/하되/쓰고/는데/지만/,') 단위로 먼저 나눈 뒤 각 절 안에서만 부정 구절을 제거해 앞 절의 긍정 선호를 지킨다
    const positiveValue = value
      .normalize('NFKC')
      // '번호 목록 대신에, 문단으로'의 쉼표는 절 경계가 아니라 대체 구문 안의 쉼이다
      .replace(/(대신(?:에)?|말고)\s*,\s*/gu, '$1 ')
      .split(/(?:[,.;!?\n]+|(?<=두고|하고|주고|하되|쓰고|는데|지만)\s+)/u)
      .map(clause => stripSubstitutedPref(clause.replace(NEGATED_PREF_CLAUSE_RE, ' '), slot))
      .join(' ');
    const hit = matchers.find(m => m.re.test(positiveValue));
    if (hit) modes[slot] = hit.mode;
  }
  // 반말은 본인 명시 요청으로 persona.honorific이 casual로 바뀐 경우에만 쓴다(foldLedger가 보장)
  modes.honorific = state?.persona?.honorific === 'casual' ? 'casual' : 'polite';
  return modes;
}

// srv8 GB7: 번호 목록 선호면 초안 항목에 '1. ' 순번을, 글머리표 선호면 '- '를 붙인다
const formatDraftItems = (draft, modes) => draft.map((d, i) => {
  if (modes.answer_structure === 'numbered') return `${i + 1}. ${d}`;
  if (modes.answer_structure === 'bulleted') return `- ${d}`;
  return d;
});

const say = (honorific, polite, casual) => (honorific === 'casual' ? casual : polite);
// CB3: 반말 종결 조사('야'/'이야')를 받침 유무에 맞게 붙여 비문을 없앤다
function koreanIaParticle(text) {
  const s = String(text ?? '').trim();
  if (!s) return '야';
  const last = [...s].at(-1);
  const cp = last ? last.codePointAt(0) : 0;
  if (cp >= 0xAC00 && cp <= 0xD7A3) return (cp - 0xAC00) % 28 === 0 ? '야' : '이야';
  return '야';
}

/**
 * 고른 갈래 1개로 되돌릴 수 있는 선완성 초안 1장을 만든다. 금지선 원문은 절대 싣지 않는다.
 */
export function buildPrebuiltDraft({ proposal, branchId, state, now = new Date().toISOString(), idGen = null } = {}) {
  if (isCatalystGuarded(state)) return { ok: false, code: 'GUARDED' };
  const t = getCatalystTemplate(proposal?.template_id);
  if (!t || !proposal?.proposal_id) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (state?.compartment_id === 'company' && !COMPANY_ALLOWED_INTENTS.includes(t.intent_enum)) return { ok: false, code: 'INTENT_NOT_ALLOWED' };
  const b = t.branches.find(x => x.branch_id === branchId);
  if (!b) return { ok: false, code: 'BRANCH_NOT_FOUND' };
  // GA14 · GA18: 제안 뒤 새로 생긴 금지선(forbidden_lines · forbid_list · blocked_topics)과 제목 · 템플릿이 겹치면 초안을 만들지 않는다
  const forbidNow = extractForbiddenKeywords(state);
  if (isProposalBlockedByForbid(proposal, state)) {
    return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
  }

  const modes = resolveRuleModes(state);
  const h = modes.honorific;
  const applied_rules = [];
  for (const slot of ['answer_length', 'conclusion_order', 'answer_structure', 'assertiveness', 'decision_style']) {
    if (modes[slot]) applied_rules.push({ slot_key: slot, label: humanSlotLabel(slot), mode: modes[slot] });
  }
  applied_rules.push({ slot_key: 'honorific', label: humanSlotLabel('honorific'), mode: h });

  const lines = [];
  lines.push(`${t.title} (${b.label})`);
  const conclusion = say(h, `먼저 결론부터 말씀드리면, 이번 초안의 방향은 ${b.summary}입니다.`, `결론부터 말하면, 이번 초안 방향은 ${b.summary}${koreanIaParticle(b.summary)}.`);
  if (modes.conclusion_order !== 'conclusion_last') lines.push(conclusion);
  else lines.push(say(h, '고르신 갈래에 맞춰 바로 쓸 수 있는 초안을 준비했습니다.', '고른 갈래에 맞춰 바로 쓸 수 있는 초안을 준비했어.'));

  if (modes.answer_length !== 'short') {
    if (modes.answer_structure === 'prose') {
      lines.push(say(h, `${b.steps.join(', ')} 순서로 진행하시면 됩니다.`, `${b.steps.join(', ')} 순서로 하면 돼.`));
    } else {
      lines.push(say(h, '진행 순서', '진행 순서'));
      b.steps.forEach((s, i) => lines.push(modes.answer_structure === 'bulleted' ? `- ${s}` : `${i + 1}. ${s}`));
    }
    if (modes.answer_length === 'detailed') {
      lines.push(say(h, '단계마다 끝나면 아래 완료 기준과 맞는지 한 번씩 확인해 주세요.', '단계마다 끝나면 아래 완료 기준과 맞는지 한 번씩 확인해 봐.'));
    }
  }

  lines.push('');
  lines.push(say(h, '초안', '초안'));
  for (const line of formatDraftItems(b.draft, modes)) lines.push(line);
  lines.push('');

  lines.push(`${CATALYST_TEXT.catalystDoneLabel}: ${t.done_criteria}`);
  if (modes.assertiveness === 'assertive') {
    lines.push(say(h, '자리표시자만 채우면 완성되는 구성입니다.', '자리표시자만 채우면 완성돼.'));
  } else if (modes.assertiveness === 'soft') {
    lines.push(say(h, '상황에 맞게 표현을 조금씩 다듬어 보셔도 좋습니다.', '상황에 맞게 표현을 조금씩 다듬어 봐도 좋아.'));
  }
  if (modes.decision_style === 'fast') {
    lines.push(say(h, `지금 바로 할 일은 ${b.steps[0]}입니다.`, `지금 바로 할 일은 ${b.steps[0]}${koreanIaParticle(b.steps[0])}.`));
  } else if (modes.decision_style === 'careful') {
    lines.push(say(h, '쓰기 전에 다른 갈래와 견줘 빠진 내용이 없는지 확인해 보세요.', '쓰기 전에 다른 갈래와 견줘 빠진 내용이 없는지 확인해 봐.'));
  }
  if (modes.conclusion_order === 'conclusion_last') lines.push(conclusion);
  lines.push(CATALYST_TEXT.catalystHumanNotice);

  // 금지선 원문 · 핵심어가 섞인 줄은 통째로 뺀다(사람 직접 실행 고지는 고정 문구라 유지)
  let safeLines = lines.filter(line => line === CATALYST_TEXT.catalystHumanNotice || !line || !hitsForbidden(line, forbidNow));
  // srv5 GB5 · srv7 Carbon B3: 여러 줄에 걸쳐 다단어 금지선 구절이 완성되는 경우 반환될 draftTitle과 핵심 초안 줄 보존까지 함께 검증한다
  const draftTitle = `${t.title} (${b.label})`;
  const coreDraftLines = formatDraftItems(b.draft, modes);
  const userTextOf = arr => arr.filter(l => l !== CATALYST_TEXT.catalystHumanNotice).join('\n').trim();
  const combinedWithTitle = arr => `${draftTitle}\n${userTextOf(arr)}`.trim();
  if (hitsForbidden(draftTitle, forbidNow)) {
    return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
  }
  if (Array.isArray(forbidNow.phrase_groups) && forbidNow.phrase_groups.length && hitsForbidden(combinedWithTitle(safeLines), forbidNow)) {
    for (const group of forbidNow.phrase_groups) {
      if (!Array.isArray(group) || !group.length) continue;
      const singleForbid = { keywords: [], single_keywords: [], phrase_groups: [group], raw_lines: [] };
      if (!hitsForbidden(combinedWithTitle(safeLines), singleForbid)) continue;
      // 마지막 구절 항목을 담은 줄을 제거해 교차 줄 매칭을 해소한다(제목이 포함되면 제목이 살아 있으므로 아래 재검사에서 차단)
      const lastItem = group[group.length - 1];
      const itemTerms = Array.isArray(lastItem) ? lastItem : [lastItem];
      const itemForbid = {
        keywords: itemTerms.filter(x => [...String(x)].length >= 2),
        single_keywords: itemTerms.filter(x => [...String(x)].length === 1),
        phrase_groups: [],
        raw_lines: [],
      };
      safeLines = safeLines.filter(line => line === CATALYST_TEXT.catalystHumanNotice || !line || !hitsForbidden(line, itemForbid));
    }
    const hasCoreDraft = coreDraftLines.some(line => safeLines.includes(line));
    if (safeLines[0] !== draftTitle || !hasCoreDraft || hitsForbidden(combinedWithTitle(safeLines), forbidNow) || !userTextOf(safeLines)) {
      return { ok: false, code: 'FORBIDDEN_TOPIC_BLOCKED' };
    }
  }
  const body_text = safeLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  const nowMs = toMs(now) ?? Date.now();
  return {
    ok: true,
    draft_id: typeof idGen === 'function' ? idGen('draft') : `draft-${proposal.proposal_id}-${b.branch_id}-${nowMs}`,
    proposal_id: proposal.proposal_id,
    template_id: t.template_id,
    branch_id: b.branch_id,
    title: draftTitle,
    body_text,
    applied_rules,
    generated_at: now,
    requires_human_action: true,
    human_action_notice: CATALYST_TEXT.catalystHumanNotice,
  };
}

// ── 수정 계측 ──
const codePointsOf = text => Array.from(String(text ?? '').normalize('NFC'), ch => ch.codePointAt(0));

function levenshteinSeq(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = new Int32Array(B.length + 1);
  let cur = new Int32Array(B.length + 1);
  for (let j = 0; j <= B.length; j++) prev[j] = j;
  for (let i = 1; i <= A.length; i++) {
    cur[0] = i;
    const ai = A[i - 1];
    for (let j = 1; j <= B.length; j++) {
      const sub = prev[j - 1] + (ai === B[j - 1] ? 0 : 1);
      const del = prev[j] + 1;
      const ins = cur[j - 1] + 1;
      cur[j] = sub < del ? (sub < ins ? sub : ins) : (del < ins ? del : ins);
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[B.length];
}

/**
 * 결정론적 수정 거리. 글자(코드 포인트) 레벤슈타인과 어절 레벤슈타인을 함께 낸다. edit_ratio는 글자 기준 0..1.
 */
export function computeDraftEditMetrics(originalText, editedText) {
  const a = codePointsOf(originalText);
  const b = codePointsOf(editedText);
  const edit_distance = levenshteinSeq(a, b);
  const units = Math.max(a.length, b.length);
  const edit_ratio = units > 0 ? Math.min(1, Math.round((edit_distance / units) * 10000) / 10000) : 0;
  const tokA = String(originalText ?? '').normalize('NFC').split(/\s+/u).filter(Boolean);
  const tokB = String(editedText ?? '').normalize('NFC').split(/\s+/u).filter(Boolean);
  const token_distance = levenshteinSeq(tokA, tokB);
  const tokenUnits = Math.max(tokA.length, tokB.length);
  const token_ratio = tokenUnits > 0 ? Math.min(1, Math.round((token_distance / tokenUnits) * 10000) / 10000) : 0;
  return { edit_distance, edit_ratio, units, token_distance, token_ratio };
}

/**
 * 초안 수정 저장 전 검증(CA6 · A4): 4,000자 상한 → 고위험 차단 → T1 건강 원사실 차단.
 * srv9 C-1: 서버 assertDraftSensitivityAllowed와 같이 T2에서도 회사 칸 · 성인 아님 · 재잠금이면 건강 · 가족 민감 원문을 막는다(ageStatus를 아예 넘기지 않으면 연령 판정은 호출자 몫).
 */
export function validateCatalystDraftEdit({ editedText, trialTier = 'T1', ageStatus = null, compartmentId = null, minor_relocked = false } = {}) {
  const text = typeof editedText === 'string' ? editedText : String(editedText ?? '');
  if ([...text].length > CATALYST_DRAFT_MAX_CHARS) return { ok: false, code: 'DRAFT_TOO_LONG' };
  // GA3 · srv7 GB3: NFD 정규화 후 고위험 및 T1 건강·경미 컨디션·가족 민감 원문(sensitive_raw) 모두 차단한다
  const probe = text.normalize('NFKC');
  const gateAge = minor_relocked === true && ageStatus !== 'minor_under_14' ? 'minor_14_18' : (ageStatus ?? 'unknown');
  const gateRes = runDeterministicGate({ text: probe, channel: 'in_app', ageStatus: gateAge });
  if (gateRes.blocked_high_risk === true) return { ok: false, code: 'HIGH_RISK_BLOCKED' };
  if (gateRes.sensitivity_tag === 'sensitive_raw' || HEALTH_SENSITIVE_RAW_RE.test(probe) || FAMILY_PRIVATE_SENSITIVE_RE.test(probe)) {
    if (trialTier !== 'T2') return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' };
    if (minor_relocked === true || (ageStatus !== null && ageStatus !== 'adult')) return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_MINOR' };
    if (compartmentId === 'company') return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_COMPANY' };
  }
  return { ok: true, text };
}
