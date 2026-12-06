// SHIFT 출강 운영 툴킷의 단일 정본 창구.
// 강의 자료는 라이브 화면(experiences/shift-lectures)의 data.mjs · core.mjs를 그대로 가져온다. 여기서 강의 사실을 새로 적지 않는다.
//
// ⚠ core.mjs는 './data.mjs?v=3'로 data를 부른다. Node ESM은 query string이 다르면 다른 모듈로 보므로
//   ('data.mjs'와 'data.mjs?v=1'은 서로 다른 인스턴스, 2026-12-05 Node 26.13 실측) 여기서도 같은 '?v=3'로 불러
//   core가 보는 객체와 이 툴킷이 보는 객체를 하나로 맞춘다.
import { AUDIENCES, DURATIONS, LECTURES, PILOT, SAMPLES, INSTRUCTORS, LINKS as LIVE_LINKS } from '../../../experiences/shift-lectures/data.mjs?v=3';
import {
  detailFor, checklistFor, parsePeople, nameOf, studentsOnly, fitNotes, MAX_PEOPLE,
} from '../../../experiences/shift-lectures/core.mjs';

export { AUDIENCES, DURATIONS, LECTURES, PILOT, SAMPLES, detailFor, checklistFor, parsePeople, nameOf, studentsOnly, fitNotes, MAX_PEOPLE };

/** 일곱 강의와 학교 시범 수업. */
export const ALL_LECTURES = Object.freeze([...LECTURES, PILOT]);
export const LECTURE_IDS = Object.freeze(ALL_LECTURES.map((l) => l.id));
export const AUDIENCE_IDS = Object.freeze(AUDIENCES.map((a) => a.id));
export const DURATION_IDS = Object.freeze(DURATIONS.map((d) => d.id));

export function lectureById(id) {
  const l = ALL_LECTURES.find((x) => x.id === id);
  if (!l) throw new Error(`알 수 없는 강의입니다: ${String(id)} (쓸 수 있는 값: ${LECTURE_IDS.join(', ')})`);
  return l;
}

export const audienceLabel = (id, key = 'label') => AUDIENCES.find((a) => a.id === id)?.[key] ?? '';
export const durationLabel = (id) => DURATIONS.find((d) => d.id === id)?.label ?? '';

/** 과정별 수강생 기기 요건. laptop = 노트북 필수, laptop_or_phone = 휴대폰도 됨, school = 학교가 기기와 계정을 준비. */
export const DEVICE_NEEDS = Object.freeze({
  talk: 'laptop_or_phone', report: 'laptop', automation: 'laptop', maker: 'laptop', video: 'laptop',
  promo: 'laptop_or_phone', literacy: 'school', pilot: 'school',
});
export const deviceNeedFor = (lecture) => DEVICE_NEEDS[lecture.id] ?? 'laptop_or_phone';

/** 이 강의가 받는 길이인지. 하루는 4시간 강의 둘을 묶으므로 4시간 판이 있는 강의만 된다(core의 fitsTime과 같은 기준). */
export const supportsDuration = (lecture, duration) => lecture.durations.includes(duration === 'day' ? '4h' : duration);
export const supportedDurations = (lecture) => DURATION_IDS.filter((d) => supportsDuration(lecture, d));

/** 학생이 듣는 수업인지(학교 대상을 골랐거나 학생만 듣는 강의). */
export const isSchoolContext = (lecture, audience) => audience === 'school' || studentsOnly(lecture);

/** 인원이 정원을 넘을 때의 진행 방식. core의 강사 시연 판단(detailFor)과 같은 기준을 쓴다. */
export function modeFor(lecture, people) {
  const n = parsePeople(people);
  const detail = detailFor(lecture, { headcount: n });
  if (!n || !lecture.capacity || n <= lecture.capacity) {
    return { kind: 'normal', detail, groups: 1, note: detail.modeNote || '' };
  }
  if (lecture.scalable) {
    return { kind: 'demo', detail, groups: 1, note: detail.modeNote || `${n}명이라 실습을 강사 시연으로 바꿔 진행합니다.` };
  }
  const groups = Math.ceil(n / lecture.capacity);
  const tooThin = lecture.minimum && n / groups < lecture.minimum;
  const note = tooThin
    ? `권하는 인원은 ${lecture.capacityText}이라 ${n}명이면 반 나누기나 소규모 진행을 함께 협의합니다.`
    : `권하는 인원은 ${lecture.capacityText}이라 ${n}명이면 ${groups}반으로 나눠 진행하기를 권합니다.`;
  return { kind: 'split', detail, groups, note };
}

/**
 * 강사 증거 카드. 라이브 화면의 강사(INSTRUCTORS)와 과정(LECTURES) 정본에서 끌어 쓴다(이름 · 소개 · 수상 · 정원을 여기서 새로 적지 않는다).
 * 수강생 수 · 고객사 · 절감률 주장은 없다.
 */
const LEAD = INSTRUCTORS[0];
const TALK = LECTURES.find((l) => l.id === 'talk');
const awardLine = (a) => `2026년 ${a.month} ${a.result}, ${a.text}`;
export const INSTRUCTOR_CARD = Object.freeze({
  name: LEAD.name,
  title: LEAD.role,
  display: `${LEAD.name} 강사 (${LEAD.role})`,
  evidence: Object.freeze([LEAD.lead, ...LEAD.awards.slice(0, 2).map(awardLine)]),
  safety: Object.freeze([
    '고객 개인정보, 공개 전 계약과 재무 자료, 사내 기밀은 AI에 입력하지 않습니다.',
    '실습에는 강사가 준비한 가상 연습 자료를 기본으로 사용합니다.',
    '조직에서 허용한 AI 도구와 사내 보안 기준을 먼저 확인해 그대로 따릅니다.',
    'AI 활용 이미지와 가상인물 표시 기준, 공정위 추천과 보증 심사지침을 실습 전에 안내합니다.',
  ]),
  fitsWell: Object.freeze([
    '듣기만 하는 특강이 아니라 끝날 때 실제 업무 결과물 하나를 들고 가고 싶은 조직',
    '우리 회사 문서와 반복 업무에 맞춰 실습 예시를 조율하고 싶은 팀',
    '수업 뒤 30일 질의응답과 2주 뒤 현업 적용도 1쪽 보고서가 필요한 교육 담당자',
  ]),
  fitsPoorly: Object.freeze([
    '개발자 대상 모델 파인튜닝과 엔지니어링 심화 과정',
    `수백 명 대형 강당에서 전원 개인 노트북 심화 실습을 기대하는 경우(${TALK.capacity + 1}명 이상은 강사 시연으로 진행)`,
    '사내 업무 자동화 시스템 전체를 강의 시간 안에 외주 구축해 달라는 요청(구축은 별도 진단과 계약 범위)',
  ]),
});

export const PRICING_NOTICE = '제안 기준 · 최종 금액은 협의 확정 · 부가세 별도 · 원거리 교통비 실비';

/** 12-04 정본 기준 단가 안내. 모든 금액은 제안 기준이다. */
export const PRICING_GUIDE = Object.freeze({
  standard: Object.freeze({
    id: 'standard', label: '기업·기관 정가 제안 기준', ratePerHour: 250000,
    conditions: Object.freeze([]),
    notice: PRICING_NOTICE,
  }),
  pilot: Object.freeze({
    id: 'pilot', label: '파일럿 제안 기준(첫 5곳 한정)', ratePerHour: 180000,
    conditions: Object.freeze(['첫 5곳 한정 파일럿 단가입니다.', '익명 또는 기관명으로 후기·사례 공개에 동의하시는 조건입니다.']),
    notice: PRICING_NOTICE,
  }),
  public_scale: Object.freeze({
    id: 'public_scale', label: '공공기관·학교·지자체·평생학습관', ratePerHour: null,
    rateText: '기관 강사료 등급표 준용 (예산 기준에 맞춰 협의)',
    conditions: Object.freeze(['기관 자체 강사료 등급표를 따릅니다.', '강의 녹화물을 다시 쓰시는 경우 50% 조건을 별도로 협의합니다.']),
    notice: PRICING_NOTICE,
  }),
});
export const TIER_IDS = Object.freeze(Object.keys(PRICING_GUIDE));

export const AFTERCARE_POLICY = Object.freeze({
  qnaDays: 30,
  qna: '수업 뒤 30일 동안 메일로 질문을 받습니다(수업 내용 범위 안에서 답합니다).',
  qnaSchool: '학교 수업 뒤 질문은 담당 교사를 통해서만 받습니다.',
  reportDay: 14,
  report: '수업 2주 뒤(D+14) 현업 적용도 1페이지 보고서를 드립니다(응답을 모은 만큼만 집계합니다).',
});

export const LINKS = Object.freeze({
  lectures: 'https://synk.im/shift/lectures/',
  oneTask: LIVE_LINKS.trial,
});

/** 오늘 날짜(한국 시간) YYYY-MM-DD. */
export function todayKst(now = Date.now()) {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** YYYY-MM-DD가 실제 달력 날짜인지. */
export function isYmd(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text ?? ''))) return false;
  const [y, m, d] = text.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** 달력 날짜에 일수를 더한다. 시간대와 무관하게 날짜만 계산한다(KST 날짜를 그대로 넣고 뺀다). */
export function addDays(ymd, days) {
  if (!isYmd(ymd)) throw new Error(`날짜는 YYYY-MM-DD 형식의 실제 날짜여야 합니다: ${String(ymd)}`);
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 1,234,000 꼴. */
export const won = (n) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}원`;
