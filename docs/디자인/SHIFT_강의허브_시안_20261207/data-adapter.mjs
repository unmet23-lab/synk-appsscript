// SHIFT 강의 허브 시안(2026-12-07)의 공용 자료.
// 강의 사실은 정본 experiences/shift-lectures/data.mjs를 그대로 가져온다. 여기서 더하는 것은
// 「강의가 끝나면 남는 결과물」을 미리 보여 주는 가상 예시뿐이고, 모든 견본에 「가상 예시」를 붙인다.
// 강사 사실은 docs/마케팅/SHIFT_강사소개서_20261118/src/소개서.src.html과
// docs/디자인/synk.im_줄이기_20261125/AI강의_강사_20261127/README.md(라이브 /ai/ 강사 카드)에서 옮겼다.
// 하루 과정 둘은 docs/SHIFT/출강홍보_실행꾸러미_20261206/하루7시간_강의계획서_및_가격표.md에서 옮겼다(금액은 옮기지 않는다).

import {
  LECTURES as RAW_LECTURES,
  AUDIENCES as RAW_AUDIENCES,
  DURATIONS as RAW_DURATIONS,
  GOALS,
  MONTHS as RAW_MONTHS,
  PILOT as RAW_PILOT,
  COMPARE_JOBS as RAW_COMPARE_JOBS,
  SAMPLES as RAW_SAMPLES,
  TRAP as RAW_TRAP,
  SLOTS,
} from '../../../experiences/shift-lectures/data.mjs';

/** 정본 data.mjs의 해요체 문구를 시안 화면용 담백한 ~합니다체로 정리한다(강의 공식 제목과 사실은 유지). */
function toFormal(s) {
  if (typeof s !== 'string') return s;
  const rules = [
    ['아직 정하지 않았어요', '미정'],
    ['2시간 안쪽', '2시간 이내'],
    ['30명 안쪽', '30명 이내'],
    ['20명 안쪽', '20명 이내'],
    ['12명 안쪽', '12명 이내'],
    ['바꿔요.', '진행합니다.'],
    ['가져가요.', '제공합니다.'],
    ['하나면 돼요.', '하나로 충분합니다.'],
    ['알면 돼요.', '알면 충분합니다.'],
    ['도구면 돼요.', '도구로 충분합니다.'],
    ['된 거예요.', '통과입니다.'],
    ['넣어요.', '입력합니다.'],
    ['넣어 봐요.', '입력해 봅니다.'],
    ['봐요.', '살펴봅니다.'],
    ['견줘요.', '비교합니다.'],
    ['고쳐요.', '다듬습니다.'],
    ['해요.', '합니다.'],
    ['받아요.', '받습니다.'],
    ['않아요.', '않습니다.'],
    ['있어요.', '있습니다.'],
    ['없어요.', '없습니다.'],
    ['같아요.', '같습니다.'],
    ['맞아요.', '맞습니다.'],
    ['말이에요.', '내용입니다.'],
    ['기준이에요.', '기준입니다.'],
    ['반이에요.', '소규모 반입니다.'],
    ['강의예요.', '과정입니다.'],
    ['수업이에요.', '과정입니다.'],
    ['아니에요.', '아닙니다.'],
    ['권해요.', '권장합니다.'],
    ['달라요.', '다릅니다.'],
    ['보여요.', '드러납니다.'],
    ['약속했어요.', '약속했습니다.'],
    ['근거도 없어요.', '근거도 없습니다.'],
    ['알 수 없어요.', '알 수 없습니다.'],
    ['알 수 있어요.', '알 수 있습니다.'],
    ['만들어요.', '만듭니다.'],
    ['맞춰요.', '맞춥니다.'],
    ['대조해요.', '대조합니다.'],
    ['더해요.', '추가합니다.'],
    ['골라요.', '선정합니다.'],
    ['걸어요.', '설정합니다.'],
    ['써요.', '작성합니다.'],
    ['정해요.', '정합니다.'],
    ['적어요.', '기록합니다.'],
    ['익혀요.', '익힙니다.'],
    ['알려요.', '안내합니다.'],
    ['드려요.', '안내합니다.'],
    ['채워요.', '완성합니다.'],
    ['찾아요.', '확인합니다.'],
    ['확인해요.', '확인합니다.'],
    ['계산해요.', '계산합니다.'],
    ['맞춰 봐요.', '대조합니다.'],
    ['더해 봐요.', '검산합니다.'],
    ['말해 봐요.', '설명합니다.'],
    ['답해 봐요.', '답합니다.'],
    ['찾아야 해요.', '찾아야 합니다.'],
    ['그대로예요.', '그대로입니다.'],
    ['1,265건이에요.', '1,265건입니다.'],
    ['읽어요.', '읽습니다.'],
    ['의논해요.', '협의합니다.'],
    ['보이나요?', '분명합니까?'],
    ['같은가요?', '일관됩니까?'],
    ['연기하나요?', '자연스럽습니까?'],
    ['제품인가요?', '제품입니까?'],
    ['만들었나요?', '다시 제작했습니까?'],
    ['지키는 선 셋', '핵심 주의사항 세 가지'],
    ['중·고등학생', '중고등학생'],
    ['중·고등', '중고등'],
    ['학교·기관', '학교와 기관'],
    ['지자체·지원기관', '지자체와 지원기관'],
    ['소상공인·상인', '소상공인과 상인'],
    ['그림·영상', '그림과 영상'],
    ['보고서 · 요청문', '보고서와 요청문'],
  ];
  let out = s;
  for (const [a, b] of rules) out = out.split(a).join(b);
  return out;
}

function deepFormal(v, skipKey = '') {
  if (typeof v === 'string') return skipKey === 'title' ? v : toFormal(v);
  if (Array.isArray(v)) return Object.freeze(v.map((x) => deepFormal(x)));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = deepFormal(val, k);
    return Object.freeze(o);
  }
  return v;
}

const LECTURES = deepFormal(RAW_LECTURES);
const AUDIENCES = deepFormal(RAW_AUDIENCES);
const DURATIONS = deepFormal(RAW_DURATIONS);
const MONTHS = deepFormal(RAW_MONTHS);
const PILOT = deepFormal(RAW_PILOT);
const COMPARE_JOBS = deepFormal(RAW_COMPARE_JOBS);
const SAMPLES = deepFormal(RAW_SAMPLES);
const TRAP = deepFormal(RAW_TRAP);

export { LECTURES, AUDIENCES, DURATIONS, GOALS, MONTHS, PILOT, COMPARE_JOBS, SAMPLES, TRAP, SLOTS };

/** 강의 번호로 찾기. */
export const lectureById = (id) => LECTURES.find((l) => l.id === id) || (id === PILOT.id ? PILOT : null);

/** 대상별로 맞는 강의. 학교는 시범 수업을 함께 보인다. */
export const lecturesFor = (audience) => {
  const list = LECTURES.filter((l) => !audience || l.audiences.includes(audience));
  return audience === 'school' ? [...list, PILOT] : list;
};

/** 강의마다 첫 줄에 쓰는 고민 한 문장(강사 소개서 「이런 고민이 있으면」을 다듬음). */
export const WORRY = Object.freeze({
  talk: 'AI를 써 보긴 했지만 실제 업무에 적용되지 않을 때',
  report: '보고서와 공문 작성에 시간이 너무 오래 걸릴 때',
  automation: '매주 반복하는 정형 업무를 줄이고 싶을 때',
  maker: '개발자 없이 실무용 작은 도구가 필요할 때',
  video: 'AI로 만든 영상이 어색하고 완성도가 떨어질 때',
  promo: '가게 홍보와 리뷰 관리를 혼자 감당하기 어려울 때',
  literacy: '조직의 AI 활용 기준과 학생 진로 방향을 잡아야 할 때',
  pilot: '학생들이 AI로 직접 기획하고 만들어 보는 수업이 필요할 때',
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
 * 강의마다 수업 뒤 남는 실습 결과물 견본. 모두 가상 예시다.
 * type: compare | report | automation | calculator | storyboard | promo | literacy | pilot
 */
export const PREVIEWS = Object.freeze({
  talk: sample('compare', '한 줄 요청과 다섯 칸 요청 비교', {
    note: '같은 회의 메모를 두 가지 방식으로 요청한 결과입니다.',
    jobs: COMPARE_JOBS,
    slots: SLOTS,
  }),
  report: sample('report', '1쪽 보고서와 수치 대조표', {
    note: '원자료와 한 줄씩 대조하면 그럴듯하지만 틀린 문장 세 개가 드러납니다.',
    source: TRAP.source,
    sentences: TRAP.sentences,
    checklist: TRAP.checklist,
  }),
  automation: sample('automation', '중단 조건을 갖춘 자동화 설계서', {
    note: '매주 반복하는 업무 하나를 AI가 먼저 처리하고, 이상이 있으면 멈춘 뒤 담당자에게 알립니다.',
    card: Object.freeze([
      ['맡긴 업무', '지난주 문의 기록을 유형별로 집계해 세 줄로 요약합니다.'],
      ['실행 시점', '매주 월요일 오전 9시, 휴대폰 반복 알림에 맞춰 저장해 둔 요청을 실행합니다.'],
      ['멈출 때', '숫자 칸이 비어 있거나 유형별 합계가 전체 건수와 다르면 요약을 멈추고 알립니다.'],
      ['하지 않는 일', '고객에게 답장을 보내지 않고, 고객 이름과 연락처를 옮겨 적지 않습니다.'],
      ['확인 담당', '팀 실무자 한 명이 원자료를 확인해 빈칸을 채운 뒤 다시 실행합니다.'],
    ]),
    test: '숫자 하나를 일부러 지운 자료를 넣자, 요약하지 않고 「3월 칸이 비어 있습니다」라고 알리며 멈췄습니다.',
  }),
  maker: sample('calculator', '설명 없이 바로 쓰는 업무 도구', {
    note: '숫자를 바꿔 직접 확인할 수 있습니다. 수업에서는 이런 도구를 직접 만들어 공유 링크로 배포합니다.',
    calc: CALC,
  }),
  video: sample('storyboard', '15초 세로 광고 4컷 콘티와 점검표', {
    note: '동네 국숫집을 예로 든 콘티입니다. 인물이 나오는 컷에는 「가상인물」을 표시합니다.',
    cuts: Object.freeze([
      { sec: '0~3초', shot: '이른 아침, 사장님이 가게 셔터를 올린다.', role: '끝까지 보게 만드는 첫 장면' },
      { sec: '3~7초', shot: '손으로 뽑은 면을 끓는 물에 넣는다.', role: '인물, 장소, 조명을 끝까지 유지' },
      { sec: '7~12초', shot: '혼자 온 직장인이 첫 젓가락을 들고 웃는다.', role: '굳지 않은 자연스러운 연기' },
      { sec: '12~15초', shot: '김이 오르는 멸치국수 한 그릇과 가게 이름.', role: '마지막 3초는 제품이 주인공' },
    ]),
    checks: SAMPLES.find((s) => s.id === 'ad').checks,
  }),
  promo: sample('promo', '가게 홍보물 세트', {
    note: '동네 국숫집을 예로 든 세트입니다. 가게 말투에 맞게 다듬어 휴대폰에 저장합니다.',
    intro: COMPARE_JOBS.find((j) => j.id === 'shop').five.result,
    sns: Object.freeze([
      '오늘 점심은 멸치국수 어떠세요? 11시에 문을 엽니다.',
      '비빔국수는 말씀하시면 덜 맵게 준비해 드립니다.',
      '혼자 오셔도 편한 창가 자리가 있습니다. 2시까지 영업합니다.',
    ]),
    replies: Object.freeze([
      { kind: '좋은 리뷰', text: '찾아 주셔서 감사합니다. 말씀하신 멸치국수 국물, 내일도 같은 맛으로 준비하겠습니다.' },
      { kind: '아쉬운 리뷰', text: '오래 기다리시게 해서 죄송합니다. 점심 12시대가 가장 붐비니 11시 반 전에 오시면 바로 드실 수 있습니다.' },
    ]),
  }),
  literacy: sample('literacy', '기관 점검표와 학생 진로 설계지', {
    note: '기관은 AI 활용 점검표를, 학생은 진로 설계지를 작성합니다.',
    org: Object.freeze([
      ['입력 금지 자료', '고객 개인정보, 공개 전 계약과 재무 자료, 내부 기밀'],
      ['답변 확인 순서', '출처를 묻고, 원문을 확인하고, 다른 AI에 다시 묻습니다.'],
      ['수치와 근거', TRAP.checklist[0] + ' ' + TRAP.checklist[1]],
      ['표시 기준', 'AI로 만든 이미지와 가상인물에는 표시를 남깁니다.'],
    ]),
    career: Object.freeze([
      ['관심 분야', '동물병원'],
      ['AI가 바꾸는 일', '예약 안내와 진료 기록 정리는 AI가 먼저 돕게 됩니다.'],
      ['사람이 맡는 일', '아픈 동물을 직접 살피고 보호자를 안심시키는 일'],
      ['준비할 역량', '관찰한 내용을 정확히 기록하는 능력, AI 답변을 검증하는 습관'],
    ]),
  }),
  pilot: sample('pilot', '요청을 다듬을수록 달라지는 그림 3장', {
    note: '한 학생이 요청을 두 번 고친 기록입니다.',
    rounds: Object.freeze([
      { label: '처음', ask: '우주 고양이 그려 줘.' },
      { label: '1차 수정', ask: '헬멧을 쓴 주황 고양이가 달 위에서 지구를 보는 그림.' },
      { label: '2차 수정', ask: '같은 고양이를 그림책처럼 부드러운 색으로, 지구는 왼쪽 위에 작게.' },
    ]),
  }),
});

/** 하루 7시간 연계 과정 둘. 정본 강의 두 개를 묶은 안이며, 날짜와 지역은 문의 때 정한다. */
export const DAY_COURSES = Object.freeze([
  Object.freeze({
    id: 'day-office', title: '보고서 작성부터 반복 업무 자동화까지',
    audienceText: '보고서와 공문을 매주 작성하고 반복 업무가 많은 사무직, 공무원, 팀장',
    hours: 7, capacityText: '12명 이내',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'report', text: '2번 「AI 문서와 보고서」. 조직 양식에 맞춘 1쪽 보고서와 검토 점검표를 만듭니다.' },
      { when: '오후 4시간', from: 'automation', text: '3번 「AI 업무 자동화 입문」. 매주 반복하는 업무 하나를 AI가 먼저 처리하도록 설계합니다.' },
    ]),
  }),
  Object.freeze({
    id: 'day-maker', title: '업무 활용부터 나만의 업무 도구 제작까지',
    audienceText: '개발 경험이 없는 직장인, 기획자, 창업자, 소기업 대표',
    hours: 7, capacityText: '12명 이내',
    parts: Object.freeze([
      { when: '오전 3시간', from: 'talk', text: '1번 특강과 요청문 실습. 실제 업무 하나를 AI로 끝내고 다시 쓸 요청문을 남깁니다.' },
      { when: '오후 4시간', from: 'maker', text: '4번 「코딩 없이 내 도구 만들기」. 동료에게 바로 공유할 수 있는 웹 도구를 만듭니다.' },
    ]),
  }),
]);

/**
 * 진행 형태 넷(시안 A 「진행 형태」 구역). 단일 특강, 4시간 워크숍, 하루 과정, 기관 맞춤과 4주 과정.
 * 사실은 docs/SHIFT/도서_조직도.md, SHIFT_대표강의_일곱_20261117.md, 하루7시간_강의계획서_및_가격표.md,
 * 채널_퍼널_문안모음.md, 기관용소개서_1장.md에서 옮겼다(금액은 옮기지 않는다).
 * inquiryDur와 inquiryAud는 「이 포맷으로 문의하기」가 의뢰 양식에 미리 맞출 소요 시간과 대상이다.
 * links의 from은 정본 강의 id(또는 시범 수업 'pilot')이다. DAY_COURSES는 b.html과 c.html이 그대로 쓴다.
 */
export const PROGRAM_FORMATS = Object.freeze([
  Object.freeze({
    id: 'special', no: '01', title: '단일 특별강의', duration: '90분에서 2시간', tag: '도서 연계 특강',
    inquiryDur: '2h', inquiryAud: 'company',
    summary: '기업 전 직원, 공공기관, 학교를 대상으로 실제 AI 업무 시연과 현장 실습을 진행합니다. SYNK 실전 AI 도서 저자 직강으로도 편성할 수 있습니다.',
    audience: '기업 전 직원, 공공기관, 대학, 교직원',
    capacity: '30명 이내 실습, 강당형 시연 가능',
    highlightLabel: '도서 연계',
    highlight: 'SYNK 실전 AI 도서 시리즈(『실전 AI & 바이브 코딩 매뉴얼』 등)의 핵심 방법론을 저자 직강 특강으로 편성할 수 있습니다.',
    links: Object.freeze([
      { from: 'talk', label: '01 비개발자를 위한 실전 AI 업무 활용' },
      { from: 'literacy', label: '07 AI 리터러시와 진로' },
    ]),
  }),
  Object.freeze({
    id: 'workshop', no: '02', title: '실무 집중 워크숍', duration: '4시간', tag: '핵심 결과물 완성',
    inquiryDur: '4h', inquiryAud: 'company',
    summary: '문서와 보고서, 업무 자동화, 웹 도구 제작, 광고 영상, 소상공인 마케팅 가운데 조직에 필요한 과제 1건을 끝까지 완성합니다.',
    audience: '실무 팀, 기획자, 마케터, 창업자, 소상공인',
    capacity: '과정별 6명에서 20명 소규모 밀착 실습',
    highlightLabel: '수업 방식',
    highlight: '사전 설문으로 직무와 허용 도구를 확인한 뒤, 실습 과제를 조직의 실제 업무 형태로 맞춰 진행합니다.',
    links: Object.freeze([
      { from: 'report', label: '02 AI 문서와 보고서' },
      { from: 'automation', label: '03 AI 업무 자동화 입문' },
      { from: 'maker', label: '04 코딩 없이 내 도구 만들기' },
      { from: 'video', label: '05 AI 브랜드 광고 영상 제작' },
      { from: 'promo', label: '06 소상공인 AI 마케팅 콘텐츠 제작' },
    ]),
  }),
  Object.freeze({
    id: 'oneday', no: '03', title: '하루 마스터 과정', duration: '7시간에서 8시간', tag: '하루 완성 트랙',
    inquiryDur: 'day', inquiryAud: 'company',
    summary: '오전에 기본기와 문서 설계를 마치고, 오후에 반복 업무 자동화나 실무 웹 도구 제작까지 하루 만에 끝냅니다.',
    audience: '사무직, 공무원, 팀장, 비개발 직군, 창업자',
    capacity: '12명 이내 집중 실습 (점심시간 별도)',
    highlightLabel: '추천 연계',
    highlight: '문서와 자동화 트랙(2번과 3번 연계) 또는 업무 활용과 도구 제작 트랙(1번과 4번 연계) 가운데 선택해 편성합니다.',
    links: Object.freeze([
      { from: 'report', label: '오전 02 AI 문서와 보고서' },
      { from: 'automation', label: '오후 03 AI 업무 자동화 입문' },
      { from: 'maker', label: '오후 04 코딩 없이 내 도구 만들기' },
    ]),
  }),
  Object.freeze({
    id: 'custom', no: '04', title: '기관 맞춤 및 4주 과정', duration: '2차시에서 4주', tag: '학교, 공공, 팀 심화',
    inquiryDur: '2h', inquiryAud: 'school',
    summary: '학교 2차시와 4교시 수업, 교육청과 평생학습관 연수, 팀 단위 4주 현업 적용 집중반을 목적에 맞게 설계합니다.',
    audience: '중고등학생, 학부모, 교직원, 공무원, 기업 실무 팀',
    capacity: '학교 학급 단위 또는 팀별 8명에서 12명',
    highlightLabel: '편성 범위',
    highlight: '학생 계정 없이 진행하는 학교 2차시 진로 수업, 4교시 창작 수업, 매주 업무 하나씩 자동화하는 4주 과정을 모두 지원합니다.',
    links: Object.freeze([
      { from: 'literacy', label: '07 AI 리터러시와 진로' },
      { from: 'pilot', label: '중고등 AI 창작 워크숍' },
    ]),
  }),
]);

/** 강사 둘. AI와 직접 관련된 자동화 회사, 자동화 SNS, 검증된 수상 실적만 싣는다. */
export const INSTRUCTORS = Object.freeze([
  Object.freeze({
    id: 'yuho', name: '양유호', role: 'SYNK 대표, AI 자동화 회사 운영',
    lead: 'AI 에이전트로 웹 서비스, 영상 스튜디오, 한국어 자동화 SNS까지 회사 전체를 직접 운영합니다.',
    facts: Object.freeze([
      ['법인 운영', 'AI 자동화 회사 SYNK 대표, 웹 서비스와 AI 광고 스튜디오 직접 구축'],
      ['한국어 SNS', '매일 자동으로 제작하고 발행하는 한국어 학습 채널 운영'],
      ['자동화 규모', '매일 60건 이상의 예약 업무와 20건 이상의 공개 전 자동 검수'],
      ['특강 경력', '인천외고, 분당대진고, 수성고등학교, 한국보육원 외 다수 특강'],
    ]),
    // [짧은 레이블, 요약 문장, 월, 기관, 명패 제목, 명패 부제]. b.html과 c.html은 [0], [1]만 읽는다.
    awards: Object.freeze([
      ['12월 수상작', '서울시 용산 AI 스마트도시 수상작, 용산국제업무지구 아이디어 공모 우수상 「첫 100일 동행」', '12월', '서울특별시', '서울시 용산 AI 스마트도시 수상작', '용산국제업무지구 아이디어 공모 우수상, 「첫 100일 동행」'],
      ['11월 전시작', '서울로미디어캔버스 공식 전시작, 단편 애니메이션 공모 당선작 「다리가 기억하는 것」 공공 미디어 상영 중', '11월', '서울특별시', '서울로미디어캔버스 공식 전시작', '단편 애니메이션 공모 당선작 「다리가 기억하는 것」, 공공 미디어 상영 중'],
      ['11월 본선', '의왕시 창업아이디어 파이널리스트, 청년 e-Room 최종 본선', '11월', '의왕시', '의왕시 창업아이디어 파이널리스트', '청년 e-Room 최종 본선'],
      ['10월 선정', '중소벤처기업부 모두의 창업 선정, AI 한국어 교육 부문 1라운드', '10월', '중소벤처기업부', '중소벤처기업부 모두의 창업 선정', 'AI 한국어 교육 부문 1라운드'],
      ['9월 선발', '소셜벤처 프렙스쿨 공식 선발, 14기 창업 육성 과정', '9월', '유원대 충남 앵커사업단', '소셜벤처 프렙스쿨 공식 선발', '14기 창업 육성 과정'],
    ]),
    channel: Object.freeze({ label: '인스타그램 @synk.mn', href: 'https://www.instagram.com/synk.mn/' }),
    channels: Object.freeze([
      Object.freeze({ label: '인스타그램 @synk.mn', href: 'https://www.instagram.com/synk.mn/' }),
      Object.freeze({ label: '페이스북 SYNK', href: 'https://www.facebook.com/synkworld' }),
    ]),
    img3d: '../synk.im_새로짓기_20261119/시안/assets/d/t-yuho.webp',
    photo: '../../마케팅/SHIFT_강사소개서_20261118/src/founder-480.webp',
    alt3d: '양유호 강사를 3D로 그린 인물',
  }),
  Object.freeze({
    id: 'jaeheon', name: '김재헌', role: 'AI 실무 강사',
    lead: '자신의 업무를 AI로 자동화해 운영하며, 그 실전 과정을 채널에 공개하고 있습니다.',
    facts: Object.freeze([]), awards: Object.freeze([]),
    channel: Object.freeze({ label: '페이스북 Korea with Zeo', href: 'https://www.facebook.com/profile.php?id=61596436391833' }),
    img3d: '../synk.im_줄이기_20261125/AI강의_강사_20261127/t-jaeheon.webp',
    alt3d: '김재헌 강사를 3D로 그린 인물',
  }),
]);

/** 강사 회사가 지금 실제로 운영하는 것(강사 소개서의 세 숫자). */
export const PROOF = Object.freeze([
  { n: '60+', label: '사람 손 없이 매일 정해진 시각에 실행되는 예약 업무' },
  { n: '20+', label: '공개 전에 실수를 걸러 내는 자동 검사' },
  { n: '7', label: '90분 특강부터 하루 7시간 과정까지 운영하는 대표 과정' },
]);

/** 강사 회사의 실제 예약표 가운데 여덟 줄(서울 시각). */
export const SCHEDULE = Object.freeze([
  ['05:00', '반응 좋은 공개 콘텐츠 조사', '매일'],
  ['05:30', '회사 자료 백업', '매일'],
  ['07:00', '당일 게시 영상 제작', '하루 2회'],
  ['10:00', '게시물 성과 점검', '화, 금'],
  ['14:00', 'SNS 게시물 검수와 게시', '매일'],
  ['19:30', '다음 날 콘텐츠 주제 선정', '매일'],
  ['5분마다', '변경된 코드 자동 시험', ''],
  ['10분마다', '신규 광고 의뢰 확인', ''],
]);

/** 수업 방식과 의뢰 뒤 약속(강사 소개서). */
export const PROMISES = Object.freeze([
  { t: '실습 과제를 조직의 업무로 맞춥니다', d: '수강생의 직무를 미리 확인하고, 메일, 회의록, 견적서처럼 실제 업무를 실습 과제로 씁니다.' },
  { t: '보안 기준부터 안내합니다', d: 'AI에 넣으면 안 되는 자료를 먼저 다루고, 실습용 가상 자료는 강사가 준비합니다.' },
  { t: '스스로 검증하는 방법을 제공합니다', d: '과정마다 결과물을 혼자 점검할 수 있는 기준을 함께 제공합니다.' },
  { t: '2주 뒤 현업 적용 보고서를 드립니다', d: '수업 2주 뒤 현업 적용 정도를 1쪽 보고서로 정리해 담당자에게 전달합니다.' },
]);

export const FACTS = Object.freeze({
  start: '2027년 2월부터 출강합니다.',
  cost: '정해진 요금표 없이 의뢰별로 견적합니다.',
  costWhy: '대상, 인원, 강의 시간과 횟수, 실습 준비와 장소를 기준으로 산정합니다.',
  reply: '진행 여부와 일정, 견적을 이메일로 회신합니다.',
  privacy: '학생이나 직원의 개인정보는 문의 내용에서 제외해 주십시오.',
  email: 'hello@synk.im',
});

export const LINKS = Object.freeze({
  pdf: '../../마케팅/SHIFT_강사소개서_20261118/양유호_AI강사소개서.pdf',
  intro: '../../마케팅/SHIFT_강사소개서_20261118/index.html',
  trial: 'https://synk.im/shift/ai-one-task/',
  ai: 'https://synk.im/ai/',
});

export const ASSETS = Object.freeze({
  hall: './assets/hall-front.webp',
  sceneShift: '../워크스페이스_다시짓기_20261124/시안/img/scene-shift.jpg',
  logoShift: '../../마케팅/SHIFT_강사소개서_20261118/src/logo-shift-800.webp',
});

/** 의뢰 요약서 한 장. 세 시안이 같은 글을 만든다. 첫 줄과 「대상:」「강의:」 형식은 qa/shoot.mjs가 본다. */
export function buildSummary(f) {
  const a = AUDIENCES.find((x) => x.id === f.audience);
  const l = lectureById(f.lecture);
  const d = DURATIONS.find((x) => x.id === f.duration);
  const m = MONTHS.find((x) => x.id === (f.month ?? ''));
  const lines = [
    'SHIFT 출강 의뢰',
    `대상: ${a ? a.long : '미정'}`,
    `강의: ${l ? (l.no ? `${l.no}번 ` : '') + l.title : '과정 추천 요청'}`,
    `소요 시간: ${d ? d.label : '협의'}`,
    `예상 인원: ${f.people ? `${f.people}명` : '미정'}`,
    `희망 시기: ${m && m.id ? m.label : '미정'}`,
    `${a ? a.nameLabel : '기관명'}: ${f.org || '-'}`,
    `담당자: ${f.name || '-'}`,
    `회신 이메일: ${f.email || '-'}`,
  ];
  if (f.memo) lines.push(`요청 사항: ${f.memo}`);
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
