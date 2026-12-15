// 유학 안내 홈(synk.im/study-abroad/)이 읽는 과정 자료 한 장과, 앱의 대학 목록이 함께 쓰는 과정 줄.
// 공개 묶음 도구(tools/prepare-path-app-public.mjs)가 homeFeed()로 home-feed.json을 지어 앱과 함께 싣는다.
// 그래서 하루 두 번 자료 회차가 요강을 고치면 홈을 다시 올리지 않아도 홈의 표가 따라온다.
// 남은 날은 담지 않는다. 읽는 쪽이 한국 날짜로 센다. 창, DOM, 저장소를 쓰지 않는 순수 함수만 둔다.

/** 자료의 꼴이 바뀌면 올린다. 홈은 아는 번호가 아니면 구워 둔 글을 그대로 둔다. */
export const FEED_VERSION = 1;

const LEVEL_NAME = Object.freeze({
  undergraduate: Object.freeze({ ko: '학부 신입학', en: 'Undergraduate admission' }),
  language: Object.freeze({ ko: '한국어 과정', en: 'Korean language program' }),
});

const split = (text, pattern, rest) => { const m = pattern.exec(text); return m ? [m[1], m[2] || rest] : [text, rest]; };

/** 「전북대학교 한국어학당」을 대학과 과정으로 나눈다. 과정 이름이 따로 없으면(학부) 단계 이름을 쓴다.
 *  영문의 University 뒤에 of가 오면(Hankuk University of Foreign Studies) 어디까지가 대학 이름인지 알 수 없으므로 자르지 않는다. 자르면 다른 대학이 된다.
 *  of는 대소문자를 가리지 않는다(University Of로 적은 표기도 같은 대학이다, 4차 교차 검수 GA3). */
export function splitProgramName(program) {
  const level = LEVEL_NAME[program.level];
  const [uniKo, nameKo] = split(program.name.ko, /^(\S+대학교)\s*(.*)$/u, level.ko);
  const [uniEn, nameEn] = split(program.name.en, /^(.+? University)(?!\s+[Oo][Ff]\b)\s*(.*)$/u, level.en);
  return { uni: { ko: uniKo, en: uniEn }, name: { ko: nameKo, en: nameEn } };
}

/** 처음 내는 한 학기 등록금(원). 학기마다 다르면 첫 학기 값이고, 학기 수를 모르면 null이다. */
export function firstTermFee(program) {
  // 학기 목록이 비었으면 첫 학기 값을 모른다. undefined를 주면 JSON에서 칸이 빠지므로 null을 준다(4차 교차 검수 GA4).
  if (Array.isArray(program.tuitionBySemester)) return Number.isFinite(program.tuitionBySemester[0]) ? program.tuitionBySemester[0] : null;
  // 한 해 등록금도 유한한 숫자일 때만 나눈다. null은 0원이 되고 글자는 NaN이 되어 JSON에서 null로 바뀐다(5차 교차 검수 카본 A1, GA1).
  const terms = program.semestersPerYear, tuition = program.costs?.tuition;
  return Number.isInteger(terms) && terms > 0 && Number.isFinite(tuition) ? Math.round(tuition / terms) : null;
}

/** 접수 차수 [[여는 날, 닫는 날]]. 날짜가 하나도 없으면 빈 목록이다(화면은 「일정 확인 필요」로 쓴다). */
export function applyRoundsOf(program) {
  const rounds = Array.isArray(program.applyRounds) ? program.applyRounds : [[program.applyOpens ?? null, program.applyCloses ?? null]];
  return rounds.some(([opens, closes]) => opens || closes) ? rounds.map(([opens, closes]) => [opens ?? null, closes ?? null]) : [];
}

/** 과정마다 한 줄. korean은 필요한 TOPIK 급수(0이면 급수를 묻지 않는다)다. */
export function feedPrograms(programs) {
  return programs.map((program) => ({
    id: program.id,
    ...splitProgramName(program),
    term: program.term ? { ko: program.term.ko, en: program.term.en } : null,
    korean: program.requires.topik,
    fee: firstTermFee(program),
    rounds: applyRoundsOf(program),
    checkedAt: program.checkedAt,
    source: { title: { ko: program.source.title.ko, en: program.source.title.en }, url: program.source.url },
  }));
}

/** 홈이 받는 자료 한 장. oldest는 가장 먼저 확인한 날이고 same은 모든 과정을 같은 날 확인했는지다. */
export function homeFeed(programs) {
  const list = feedPrograms(programs);
  const days = [...new Set(list.map((program) => program.checkedAt))].sort();
  return { version: FEED_VERSION, oldest: days[0] ?? null, same: days.length === 1, programs: list };
}
