// SHIFT 강의 허브 시안(2026-12-07)의 공용 자료.
// 강의 사실은 정본 experiences/shift-lectures/data.mjs를 그대로 가져온다. 여기서 더하는 것은
// 「강의가 끝나면 남는 결과물」을 미리 보여 주는 가상 예시뿐이고, 모든 견본에 「가상 예시」를 붙인다.
// 강사 사실은 docs/마케팅/SHIFT_강사소개서_20261118/src/소개서.src.html과
// docs/디자인/synk.im_줄이기_20261125/AI강의_강사_20261127/README.md(라이브 /ai/ 강사 카드)에서 옮겼다.
// 하루 과정 둘은 docs/SHIFT/출강홍보_실행꾸러미_20261206/하루7시간_강의계획서_및_가격표.md에서 옮겼다(금액은 옮기지 않는다).

import {
  LECTURES, AUDIENCES, DURATIONS, GOALS, MONTHS, PILOT, COMPARE_JOBS, SAMPLES, TRAP, SLOTS,
} from '../../../experiences/shift-lectures/data.mjs';

export { LECTURES, AUDIENCES, DURATIONS, GOALS, MONTHS, PILOT, COMPARE_JOBS, SAMPLES, TRAP, SLOTS };

/** 강의 번호로 찾기. */
export const lectureById = (id) => LECTURES.find((l) => l.id === id) || (id === PILOT.id ? PILOT : null);

/** 대상별로 맞는 강의. 학교는 시범 수업을 함께 보인다. */
export const lecturesFor = (audience) => {
  const list = LECTURES.filter((l) => !audience || l.audiences.includes(audience));
  return audience === 'school' ? [...list, PILOT] : list;
};

/** 강의마다 첫 줄에 쓰는 고민 한 문장(강사 소개서 「이런 고민이 있으면」 그대로). */
export const WORRY = Object.freeze({
  talk: 'AI를 써 보긴 했는데, 일에는 안 붙어요',
  report: '보고서와 공문 쓰는 데 하루가 가요',
  automation: '매주 같은 일을 손으로 되풀이해요',
  maker: '작은 도구 하나가 아쉬운데 개발자가 없어요',
  video: 'AI로 영상을 만들면 싸 보여요',
  promo: '가게 홍보를 혼자 다 해요',
  literacy: 'AI 답을 어디까지 믿어야 할지 모르겠어요',
  pilot: '학생들이 AI로 직접 만들어 보면 좋겠어요',
});

/** 4번 「코딩 없이 내 도구 만들기」의 견본 도구: 교육 물품 상자 계산기(정본 SAMPLES의 tool). */
export const CALC = Object.freeze({
  title: '교육 물품 상자 계산기',
  peopleLabel: '신청 인원', perLabel: '한 상자에 드는 수', resultLabel: '주문할 상자',
  people: 27, per: 10,
  checks: Object.freeze([{ people: 10, per: 10, boxes: 1 }, { people: 11, per: 10, boxes: 2 }, { people: 27, per: 10, boxes: 3 }]),
});

/** 상자 수 계산. 숫자가 아니거나 0 이하면 null. */
export function calcBoxes(people, per) {
  const p = Math.floor(Number(people)), q = Math.floor(Number(per));
  if (!Number.isFinite(p) || !Number.isFinite(q) || p <= 0 || q <= 0) return null;
  return Math.ceil(p / q);
}

const sample = (type, title, body) => Object.freeze({ type, title, sample: true, ...body });

/**
 * 강의마다 「끝나면 이런 것이 남아요」 견본. 모두 가상 예시다.
 * type: compare | report | automation | calculator | storyboard | promo | literacy | pilot
 */
export const PREVIEWS = Object.freeze({
  talk: sample('compare', '한 줄 요청과 다섯 칸 요청을 견줘 봐요', {
    note: '같은 회의 메모를 두 가지로 맡긴 결과예요.',
    jobs: COMPARE_JOBS,
    slots: SLOTS,
  }),
  report: sample('report', '한 쪽 보고서와 숫자 대조표', {
    note: '원자료와 한 줄씩 맞춰 보면, 그럴듯한 문장 셋이 틀린 것이 드러나요.',
    source: TRAP.source,
    sentences: TRAP.sentences,
    checklist: TRAP.checklist,
  }),
  automation: sample('automation', '멈출 때를 아는 자동화 한 장', {
    note: '매주 하던 일 하나를 AI가 먼저 처리하고, 이상하면 멈추고 사람을 불러요.',
    card: Object.freeze([
      ['맡긴 일', '지난주 문의 기록을 갈래별로 세어 세 줄로 정리해요.'],
      ['시작하는 때', '매주 월요일 오전 9시, 휴대폰 반복 알림이 울리면 저장한 요청을 불러요.'],
      ['멈출 때', '숫자 칸이 비어 있거나, 갈래별 합이 전체 건수와 다르면 정리를 멈추고 알려요.'],
      ['하지 않는 것', '고객에게 답장을 보내지 않아요. 고객 이름과 연락처를 옮겨 적지 않아요.'],
      ['멈췄을 때 볼 사람', '팀 실무자 한 명이 원자료를 열어 빈칸을 채우고 다시 불러요.'],
    ]),
    test: '일부러 숫자 하나를 지운 자료를 넣었더니, 정리하지 않고 「3월 칸이 비어 있어요」라고 멈췄어요.',
  }),
  maker: sample('calculator', '설명 없이 써도 되는 작은 도구 하나', {
    note: '숫자를 바꿔 보세요. 수업에서는 이런 도구를 직접 만들어 공유 주소로 보내요.',
    calc: CALC,
  }),
  video: sample('storyboard', '15초 세로 광고 네 컷과 점검표', {
    note: '동네 국숫집을 예로 든 콘티예요. 사람이 나오는 컷에는 「가상인물」을 표시해요.',
    cuts: Object.freeze([
      { sec: '0~3초', shot: '이른 아침, 사장님이 가게 셔터를 올려요.', role: '볼 이유 한 문장' },
      { sec: '3~7초', shot: '손으로 면을 뽑아 끓는 물에 넣어요.', role: '인물, 장소, 빛을 끝까지 같게' },
      { sec: '7~12초', shot: '혼자 온 직장인이 첫 젓가락을 들고 웃어요.', role: '굳지 않고 연기하는 사람' },
      { sec: '12~15초', shot: '김이 오르는 멸치국수 한 그릇과 가게 이름.', role: '마지막 3초의 주인공은 제품' },
    ]),
    checks: SAMPLES.find((s) => s.id === 'ad').checks,
  }),
  promo: sample('promo', '가게 홍보물 한 벌', {
    note: '동네 국숫집을 예로 든 한 벌이에요. 내 말투로 고쳐 휴대폰에 저장해 가요.',
    intro: COMPARE_JOBS.find((j) => j.id === 'shop').five.result,
    sns: Object.freeze([
      '오늘 점심은 멸치국수 어떠세요? 11시에 문 열어요.',
      '비빔국수는 매운맛을 덜어 달라고 하시면 맞춰 드려요.',
      '혼자 오셔도 편한 창가 자리가 있어요. 2시까지 엽니다.',
    ]),
    replies: Object.freeze([
      { kind: '좋은 리뷰', text: '찾아 주셔서 고맙습니다. 말씀하신 멸치국수 국물, 내일도 같은 맛으로 끓여 둘게요.' },
      { kind: '아쉬운 리뷰', text: '기다리시게 해서 죄송합니다. 점심 12시대가 가장 붐벼서, 11시 반 전에 오시면 바로 드실 수 있어요.' },
    ]),
  }),
  literacy: sample('literacy', '기관 점검표와 학교 진로 한 장', {
    note: '기관은 점검표 한 장을, 학생은 진로 한 장을 채워 가요.',
    org: Object.freeze([
      ['넣으면 안 되는 자료', '고객 개인정보, 공개 전 계약과 재무 자료, 내부 비밀'],
      ['답을 확인하는 순서', '출처를 묻고, 원문을 열고, 다른 AI에 되물어요.'],
      ['숫자와 까닭', TRAP.checklist[0] + ' ' + TRAP.checklist[1]],
      ['표시 기준', 'AI로 만든 그림과 가상인물에는 표시를 해요.'],
    ]),
    career: Object.freeze([
      ['관심 분야', '동물 병원'],
      ['AI가 바꾸는 일', '예약 안내와 진료 기록 정리는 AI가 먼저 돕게 돼요.'],
      ['그래도 사람이 하는 일', '아픈 동물을 직접 살피고 보호자를 안심시키는 일'],
      ['내가 준비할 소양', '관찰한 것을 정확히 적는 힘, AI 답을 확인하는 습관'],
    ]),
  }),
  pilot: sample('pilot', '요청을 고칠수록 달라지는 그림 세 장', {
    note: '한 학생이 요청을 두 번 고친 기록이에요.',
    rounds: Object.freeze([
      { label: '처음', ask: '우주 고양이 그려 줘.' },
      { label: '한 번 고침', ask: '헬멧을 쓴 주황 고양이가 달 위에서 지구를 보는 그림.' },
      { label: '두 번 고침', ask: '같은 고양이를 그림책처럼 부드러운 색으로, 지구는 왼쪽 위에 작게.' },
    ]),
  }),
});

/** 하루 7시간 연계 과정 둘. 정본 강의 두 개를 이어 붙인 안이며, 날짜와 지역은 문의 때 정한다. */
export const DAY_COURSES = Object.freeze([
  Object.freeze({
    id: 'day-office', title: '보고서부터 반복 업무 자동화까지 하루 완성',
    audienceText: '보고서와 공문을 매주 쓰고 반복 업무가 많은 사무직, 공무원, 팀장',
    hours: 7, capacityText: '12명 안쪽',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'report', text: '2번 「AI 문서와 보고서」로 우리 양식의 한 쪽 보고서와 검토 점검표를 만들어요.' },
      { when: '오후 4시간', from: 'automation', text: '3번 「AI 업무 자동화 입문」으로 매주 하던 일 하나를 AI가 먼저 처리하게 해요.' },
    ]),
  }),
  Object.freeze({
    id: 'day-maker', title: 'AI와 일하는 법부터 내 업무 도구까지 하루 완성',
    audienceText: '개발을 배운 적 없는 직장인, 기획자, 창업자, 소기업 대표',
    hours: 7, capacityText: '12명 안쪽',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'talk', text: '1번 특강과 요청 저장 실습으로 내 업무 하나를 AI로 끝내고 다시 쓸 요청을 남겨요.' },
      { when: '오후 4시간', from: 'maker', text: '4번 「코딩 없이 내 도구 만들기」로 남에게 보낼 수 있는 작은 웹 도구를 만들어요.' },
    ]),
  }),
]);

/** 강사 둘. 라이브 /ai/ 강사 카드와 강사 소개서에 있는 사실만 쓴다. */
export const INSTRUCTORS = Object.freeze([
  Object.freeze({
    id: 'yuho', name: '양유호', role: '1인 기업 전문 강사',
    lead: '건축과 심리학을 공부했고, 무대와 영상에서 일했고, 몽골의 학원에서 학생 상담과 수업 운영을 맡았어요. 지금은 AI와 함께 회사를 만들어요.',
    facts: Object.freeze([
      ['2026', '몽골 울란바토르 Skyline Edu 전 부원장'],
      ['10년', '엔터테인먼트와 광고 업계, 넷플릭스 「보라! 데보라」 오프닝 시퀀스 출연'],
      ['학력', '중앙대학교 심리학과'],
    ]),
    awards: Object.freeze([
      ['당선', '서울로미디어캔버스 단편 애니메이션 공모 「다리가 기억하는 것」'],
      ['본선', '의왕시 청년 e-Room 창업아이디어 공모전'],
      ['진출', '모두의 창업 프로젝트 1라운드'],
      ['선정', '소셜벤처 프렙스쿨 14기'],
    ]),
    channel: Object.freeze({ label: '인스타그램 synk.mn', href: 'https://www.instagram.com/synk.mn/' }),
    img3d: '../synk.im_새로짓기_20261119/시안/assets/d/t-yuho.webp',
    photo: '../../마케팅/SHIFT_강사소개서_20261118/src/founder-480.webp',
    alt3d: '양유호 강사를 3D로 그린 인물',
  }),
  Object.freeze({
    id: 'jaeheon', name: '김재헌', role: '강사',
    lead: '자기 일을 AI로 돌리고, 그 과정을 채널에 공개해 왔어요.',
    facts: Object.freeze([]), awards: Object.freeze([]),
    channel: Object.freeze({ label: '페이스북 Korea with Zeo', href: 'https://www.facebook.com/profile.php?id=61596436391833' }),
    img3d: '../synk.im_줄이기_20261125/AI강의_강사_20261127/t-jaeheon.webp',
    alt3d: '김재헌 강사를 3D로 그린 인물',
  }),
]);

/** 강사 회사가 지금 실제로 돌리는 것(강사 소개서의 세 숫자). */
export const PROOF = Object.freeze([
  { n: '60+', label: '사람 없이 제시간에 도는 강사 회사의 예약된 일' },
  { n: '20+', label: '공개하기 전에 실수를 막는 자동 검사' },
  { n: '7', label: '90분 특강부터 하루 7시간 과정까지 대표 강의' },
]);

/** 강사 회사의 실제 예약표 가운데 여덟 줄(서울 시각). */
export const SCHEDULE = Object.freeze([
  ['05:00', '잘된 공개 콘텐츠 조사', '매일'],
  ['05:30', '회사 자료 백업', '매일'],
  ['07:00', '오늘 올릴 영상 제작', '매일 두 번'],
  ['10:00', '올린 게시물 성과 점검', '화, 금'],
  ['14:00', 'SNS 게시물 자체 검수와 게시', '매일'],
  ['19:30', '내일 만들 주제 찾기', '매일'],
  ['5분마다', '바뀐 코드 시험', ''],
  ['10분마다', '새 광고 의뢰서 받기', ''],
]);

/** 수업 방식과 의뢰 뒤 약속(강사 소개서). */
export const PROMISES = Object.freeze([
  { t: '과제를 그 회사의 일로 바꿔요', d: '수강생의 직무를 여쭙고, 실습 예시를 메일, 회의록, 견적서처럼 그 회사의 일로 바꿔 가요.' },
  { t: '넣으면 안 되는 자료부터 말해요', d: '실습용 가상 자료는 강사가 준비해 가요.' },
  { t: '혼자 확인하는 법까지 드려요', d: '결과물이 제대로 됐는지 혼자 확인하는 법을 강의마다 드려요.' },
  { t: '2주 뒤 적용도 보고서를 드려요', d: '수업 2주 뒤 현업 적용도를 한 쪽 보고서로 정리해 담당자께 드려요.' },
]);

export const FACTS = Object.freeze({
  start: '출강은 2027년 2월부터 해요.',
  cost: '요금표 대신 의뢰마다 견적을 드려요.',
  costWhy: '대상과 인원, 강의 시간과 횟수, 실습 준비와 장소로 정해요.',
  reply: '진행 여부와 일정, 견적을 메일로 답드려요.',
  privacy: '학생이나 직원의 개인 자료는 문의에 적지 말아 주세요.',
  email: 'hello@synk.im',
});

export const LINKS = Object.freeze({
  pdf: '../../마케팅/SHIFT_강사소개서_20261118/양유호_AI강사소개서.pdf',
  intro: '../../마케팅/SHIFT_강사소개서_20261118/index.html',
  trial: 'https://synk.im/shift/ai-one-task/',
  ai: 'https://synk.im/ai/',
});

export const ASSETS = Object.freeze({
  hall: '../synk.im_새로짓기_20261119/시안/assets/hall.webp',
  sceneShift: '../워크스페이스_다시짓기_20261124/시안/img/scene-shift.jpg',
  logoShift: '../../마케팅/SHIFT_강사소개서_20261118/src/logo-shift-800.webp',
});

/** 의뢰 요약서 한 장. 세 시안이 같은 글을 만든다. */
export function buildSummary(f) {
  const a = AUDIENCES.find((x) => x.id === f.audience);
  const l = lectureById(f.lecture);
  const d = DURATIONS.find((x) => x.id === f.duration);
  const m = MONTHS.find((x) => x.id === (f.month ?? ''));
  const lines = [
    'SHIFT 출강 의뢰',
    `대상: ${a ? a.long : '아직 모름'}`,
    `강의: ${l ? (l.no ? `${l.no}번 ` : '') + l.title : '추천받고 싶어요'}`,
    `길이: ${d ? d.label : '의논해요'}`,
    `인원: ${f.people ? `${f.people}명` : '아직 모름'}`,
    `희망 시기: ${m ? m.label : '아직 정하지 않았어요'}`,
    `${a ? a.nameLabel : '회사·학교·기관 이름'}: ${f.org || '-'}`,
    `담당자: ${f.name || '-'}`,
    `회신 메일: ${f.email || '-'}`,
  ];
  if (f.memo) lines.push(`메모: ${f.memo}`);
  return lines.join('\n');
}

/** 메일로도 보낼 수 있게 mailto 주소를 만든다. */
export const mailtoFor = (f) =>
  `mailto:${FACTS.email}?subject=${encodeURIComponent('SHIFT 출강 의뢰')}&body=${encodeURIComponent(buildSummary(f))}`;

/** 회신 메일 칸이 쓸 만한지. */
export const okEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());

/** 화면에 쓰지 않는 낱말(AI 도구 고유명사). 검사 스크립트와 함께 쓴다. */
export const BANNED_WORDS = Object.freeze([
  'ChatGPT', 'Claude', 'Gemini', 'GPT', 'Flow', 'CapCut', 'Midjourney', 'Suno', 'Vrew', 'Veo', 'Canva',
  '챗지피티', '챗GPT', '클로드', '제미나이', '미드저니', '캡컷', '브루', '수노', '캔바',
]);
