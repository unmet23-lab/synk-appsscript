// PATH 「일자리 사다리」의 자료와 셈, 「내 기록 한 장」. 순수 함수만 둔다(창 · DOM · 저장소를 쓰지 않는다).
// 사실 근거: docs/PATH_정착관리/조사/8_부족직종과_자격조건.md. D-10 점수제 면제는 Study in Korea 안내에서 확인했다.
// 비자나 취업을 판정하지 않는다: 내가 고른 값과 참고 조건을 나란히 놓고, 모르는 칸은 「확인할 칸」으로 남긴다.

/** 근거 조사 문서의 날짜. D-10 점수제 면제만 2026-12-04에 다시 확인했다. */
export const LADDER_CHECKED = '2026-10-22';
const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
const B = (ko, en) => ({ ko, en });

export const LADDER_NOTICE = deepFreeze(B('참고 기준이며 실제 자격 심사는 하이코리아 최신 매뉴얼과 출입국사무소 기준을 따라요.', 'For reference only. Actual decisions follow the latest HiKorea manual and the immigration office.'));
export const STAGES = deepFreeze([
  { id: 'abroad', ...B('해외에서 준비 중', 'Preparing abroad') }, { id: 'd4', ...B('어학연수 (D-4)', 'Language study (D-4)') },
  { id: 'd2', ...B('대학 · 대학원 (D-2)', 'Degree study (D-2)') }, { id: 'd10', ...B('구직 (D-10)', 'Job seeking (D-10)') },
  { id: 'e9', ...B('근로 (E-9 · E-10 · H-2)', 'Working (E-9, E-10 or H-2)') }, { id: 'e7', ...B('취업 (E-7)', 'Skilled work (E-7)') },
  { id: 'f', ...B('거주 · 동포 · 가족 (F 계열)', 'Residence, ethnic Korean or family (F)') }, { id: 'other', ...B('그 밖', 'Other') }
]);
export const DEGREES = deepFreeze([
  { id: 'high', ...B('고등학교', 'High school') }, { id: 'associate', ...B('전문학사', 'Associate') },
  { id: 'bachelor', ...B('학사', 'Bachelor’s') }, { id: 'master', ...B('석사 이상', 'Master’s or above') }
]);
/** 학위를 받은 곳. 여러 길이 「국내 학위」를 묻는다. */
export const DEGREE_PLACES = deepFreeze([{ id: 'kr', ...B('한국', 'Korea') }, { id: 'abroad', ...B('다른 나라', 'Another country') }]);

const SRC = {
  hikorea: { ...B('하이코리아', 'HiKorea'), url: 'https://www.hikorea.go.kr/' }, kuksiwon: { ...B('한국보건의료인국가시험원(국시원)', 'Korea Health Personnel Licensing Examination Institute (KHPLEI)'), url: 'https://www.kuksiwon.or.kr/' },
  qnet: { ...B('Q-net', 'Q-net'), url: 'https://www.q-net.or.kr/' }, socinet: { ...B('사회통합정보망', 'Social Integration Network'), url: 'https://www.socinet.go.kr/' },
  work24: { ...B('고용24', 'Work24'), url: 'https://www.work24.go.kr/' }, study: { ...B('Study in Korea', 'Study in Korea'), url: 'https://www.studyinkorea.go.kr/' },
  topik: { ...B('TOPIK', 'TOPIK'), url: 'https://www.topik.go.kr/' }
};
const MOJ_2030 = B('법무부 「2030 이민정책 미래전략」, 2024 연구용역의 최소 추정', 'Ministry of Justice 2030 strategy, minimum estimate from a 2024 study');
const MOJ_WAGE = B('법무부 2026 임금 요건 공고', 'Ministry of Justice 2026 wage notice');
export const CAREER_TRACKS = deepFreeze([
  { id: 'care-e72', visa: 'E-7-2', visaName: B('준전문 취업비자', 'Semi-professional work visa'), ...B('돌봄 · 요양보호사', 'Elder care worker'), shortage: { value: 222200, ...B('2030년 사회복지업에서 모자랄 사람', 'Workers short in social welfare by 2030'), source: MOJ_2030 }, wage: { manwon: 2589, source: MOJ_WAGE },
    facts: [B('교육 320시간을 마치고 한국보건의료인국가시험원(국시원)의 컴퓨터 시험 80문항을 봐요. 공고에 외국어 시험 안내가 없어 한국어 시험으로 준비해요.', 'Finish 320 training hours, then an 80-question computer exam. The notice mentions no other language, so prepare in Korean.'), B('요양보호사(E-7-2) 시범 운영은 지침상 2026년까지예요. 2027년 이후는 새 공고를 확인하세요.', 'Guidelines run the elder care worker (E-7-2) pilot through 2026. Check new notices for 2027 onward.')], links: [SRC.kuksiwon, SRC.hikorea] },
  { id: 'mfg-e74', visa: 'E-7-4', visaName: B('숙련기능인력 비자', 'Skilled worker visa'), ...B('지방 제조 · 숙련기능인력', 'Skilled manufacturing worker'), shortage: { value: 253400, ...B('2030년 제조업에서 모자랄 사람', 'Workers short in manufacturing by 2030'), source: MOJ_2030 }, wage: { manwon: 2600, source: MOJ_WAGE },
    facts: [B('300점 가운데 200점 이상이고 소득과 한국어는 각각 50점 이상이어야 해요. TOPIK 4급이면 한국어 만점 120점, 2급이면 50점이에요.', 'You need 200 of 300 points, with at least 50 each for income and Korean. TOPIK 4 gives the full 120 Korean points and TOPIK 2 gives 50.'), B('한국어 요건은 바뀔 수 있어요. 신청하기 전에 하이코리아에서 최신 기준을 확인하세요.', 'The Korean requirement can change. Check the latest rules on HiKorea before you apply.'), B('기능사는 필기와 실기가 각각 60점 이상이면 합격이에요.', 'For a craftsman certificate, score at least 60 on both the written and practical tests.')], links: [SRC.hikorea, SRC.qnet] },
  { id: 'region-f2r', visa: 'F-2-R', visaName: B('지역특화 거주비자', 'Regional residence visa'), ...B('지역특화 우수인재 정주', 'Regional settlement'), shortage: null, wage: null,
    facts: [B('인구감소지역 89곳과 관심지역이 바탕이고 전북은 10개 시군이 함께해 왔어요. 참여 지역은 공고마다 달라요.', 'It is built on 89 depopulating areas plus areas of concern. Ten Jeonbuk cities and counties have taken part. Check each notice for current areas.'), B('2026년 8월 3일부터 한국어 기준은 TOPIK 3급이에요. 생활과 일에는 4급을 권해요.', 'Since 3 August 2026 the Korean level is TOPIK 3. We suggest level 4 for daily life and work.')], links: [SRC.hikorea, SRC.socinet] },
  { id: 'tech-e71', visa: 'E-7-1', visaName: B('전문인력 취업비자', 'Professional work visa'), ...B('IT · 공학 전문인력', 'IT and engineering professional'), shortage: { value: 70200, ...B('2030년 정보통신업에서 모자랄 사람', 'Workers short in information and communications by 2030'), source: MOJ_2030 }, wage: { manwon: 3112, source: MOJ_WAGE },
    facts: [B('관련 석사, 학사와 경력 1년, 경력 5년 가운데 하나가 기본이에요. 국내 학사는 전공과 상관없이 되는 직종도 있어요.', 'The usual routes are a related master’s, a bachelor’s plus one year, or five years of experience. Some jobs accept any major from a Korean bachelor’s.'), B('한국어 급수는 권장이에요. 일하며 소통하려면 TOPIK 4급을 목표로 해요.', 'The Korean level is a suggestion. Aim for TOPIK 4 to communicate at work.')], links: [SRC.hikorea, SRC.work24] },
  { id: 'grad-d10', visa: 'D-10', visaName: B('구직 비자', 'Job-seeking visa'), ...B('졸업 후 구직', 'Job search after graduation'), shortage: null, wage: null,
    facts: [B('국내 전문학사 이상 졸업 3년 이내이고 유효한 TOPIK 4급 이상(발표일 2년 이내), KIIP 4단계 이수(중간평가 합격), 사전평가 5단계 배정 가운데 하나가 있으면 점수제 면제로 안내돼요. 신청 전에 최신 판을 다시 확인하세요.', 'With a Korean associate degree or higher earned within 3 years, plus any one of a valid TOPIK 4 or above (result within 2 years), completed KIIP level 4 (interim test passed) or pre-test placement in level 5, guides list a points exemption. Recheck the latest version before applying.')], links: [SRC.hikorea, SRC.study] }
]);
export const TRACK_IDS = CAREER_TRACKS.map((t) => t.id);

const level = (v, max) => { const n = typeof v === 'string' && /^\d$/.test(v) ? Number(v) : v; return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };
const oneOf = (v, list) => (list.some((x) => x.id === v) ? v : null);

/** 법무부 연계표: 유효한 TOPIK 급수로 배정되는 KIIP 단계. 0급이면 사전평가, 표에 없는 값은 stage가 null이다. */
export function kiipFromTopik(topikLevel) {
  const n = level(topikLevel, 6);
  if (n === null) return { stage: null, needsAssessment: false, ...B('TOPIK 급수를 골라 주세요', 'Choose a TOPIK level') };
  if (n === 0) return { stage: null, needsAssessment: true, ...B('사전평가 필요', 'Placement test needed') };
  const stage = Math.min(5, n + 1);
  return { stage, needsAssessment: false, ...B(`KIIP ${stage}단계 배정`, `Placed in KIIP level ${stage}`) };
}

export function normalizeLadder(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { stage: oneOf(r.stage, STAGES), topik: level(r.topik, 6), kiip: level(r.kiip, 5), degree: oneOf(r.degree, DEGREES), degreePlace: oneOf(r.degreePlace, DEGREE_PLACES), trackId: TRACK_IDS.includes(r.trackId) ? r.trackId : TRACK_IDS[0] };
}

const DEG = { high: 0, associate: 1, bachelor: 2, master: 3 };
// status: met · need · check는 필수 칸이고 bonus는 권장이라 칸 수에 넣지 않는다.
const row = (status, key, ko, en, next) => ({ status, key, ko, en, next: next || null });
// 한국어 칸: TOPIK 급수나 같은 단계의 KIIP 이수. 사전평가 배정 단계는 한 단계 낮춰 고르게 화면에서 안내한다(4단계 배정 = 3단계 이수).
// 둘 다 안 골랐거나 「없음」이면 사전평가가 있을 수 있어 확인할 칸이다.
function korean(v, need, soft = false) {
  const label = B(`TOPIK ${need}급 또는 KIIP ${need}단계${soft ? ' (권장)' : ''}`, `TOPIK ${need} or KIIP level ${need}${soft ? ' (suggested)' : ''}`);
  if ((v.topik ?? -1) >= need || (v.kiip ?? -1) >= need) return { ...row(soft ? 'bonus' : 'met', 'korean', label.ko, label.en), filled: true };
  if (v.topik === null && v.kiip === null) return row(soft ? 'bonus' : 'check', 'korean', soft ? label.ko : `${label.ko} 확인`, soft ? label.en : `Check: ${label.en}`, 'topik');
  if (!soft && !v.topik && !v.kiip) return row('check', 'korean', `${label.ko}, 사전평가 ${need + 1}단계 배정도 확인`, `${label.en}. A placement in level ${need + 1} may also count`, 'socinet');
  const up = need - Math.max(v.topik ?? 0, v.kiip ?? 0);
  return row(soft ? 'bonus' : 'need', 'korean', `${label.ko} (지금보다 ${up}급·단계 더 필요)`, `${label.en}: ${up} more level${up === 1 ? '' : 's'}`, 'topik');
}
function krDegree(v, min, ko, en) {
  if (v.degree === null) return row('check', 'degree', `${ko} 확인`, `Check: ${en}`, 'study');
  if (DEG[v.degree] < min) return row('need', 'degree', ko, en, 'study');
  if (v.degreePlace === null) return row('check', 'degree', `${ko}: 학위를 받은 곳 확인`, `${en}: check where you studied`, 'study');
  return v.degreePlace === 'kr' ? row('met', 'degree', ko, en) : row('need', 'degree', ko, en, 'study');
}
function stageRow(v, ids, ko, en) {
  if (v.stage === null) return row('check', 'stage', `${ko} 확인`, `Check: ${en}`, 'hikorea');
  return ids.includes(v.stage) ? row('met', 'stage', ko, en) : row('need', 'stage', ko, en, 'hikorea');
}
const check = (key, ko, en, next = 'hikorea') => row('check', key, ko, en, next);
const D10_POINTS = () => check('korean', '국내 대학 졸업자 점수제 면제: TOPIK 4급 또는 KIIP 4단계(국외 학위는 일반 점수표 확인)', 'Points exemption (Korean uni graduates): TOPIK 4 or KIIP 4 (foreign degrees follow the general points table)', 'study');

const RULES = {
  'care-e72': (v) => [stageRow(v, ['d2', 'd10'], '유학(D-2)이나 구직(D-10) 상태', 'D-2 or D-10 status'), korean(v, 3), krDegree(v, 1, '국내 전문학사 이상', 'Korean associate degree or higher'),
    check('certificate', '요양보호사 교육 320시간과 한국보건의료인국가시험원(국시원) 시험 80문항', '320 training hours and the 80-question care exam', 'kuksiwon'),
    check('job', '노인의료복지시설 근로계약, 연 2,589만 원 이상', 'Contract with an elder care facility at KRW 25.89 million a year or more', 'jobs')],
  'mfg-e74': (v) => {
    const pts = Math.max(v.topik ?? 0, v.kiip ?? 0), now = pts >= 4 ? 120 : pts === 3 ? 80 : pts === 2 ? 50 : 0, k = korean(v, 2);
    // 한국어 요건을 첫 연장 때까지 미뤄 주는 유예는 2026-12-31에 끝난다(법무부 취업비자 안내 길잡이, 2026-11-02 시행 기준). 2026-12-25까지 연장 발표를 찾지 못했다.
    // 끝나는 날은 화면에 적지 않는다. 그날까지는 유예가 살아 있고 뒤에 바뀔 수도 있어, 미달로 단정하지 않고 확인할 칸으로 둔다.
    const lang = k.status === 'met' ? { ...k, ko: `한국어 ${now}점 (최소 50점)`, en: `Korean ${now} points (minimum 50)` } : { ...k, status: 'check', ko: `${k.ko} (신청 전에 하이코리아에서 최신 요건을 보세요)`, en: `${k.en} (see the latest rules on HiKorea before you apply)` };
    return [stageRow(v, ['e9'], 'E-9 · E-10 · H-2로 일하는 상태', 'Working on E-9, E-10 or H-2'), lang,
      check('tenure', '최근 10년 중 4년 이상 체류(비수도권 3년 이상 + 광역지자체 추천 포함), 지금 회사 1년 이상', '4+ years stay in last 10 years (or 3+ years outside capital area with regional recommendation), 1+ year at current employer'),
      check('recommend', '지금 다니는 회사의 추천', 'Recommendation from your current company'),
      check('points', '300점 가운데 200점', '200 of 300 points'),
      check('job', '연 2,600만 원 이상, 2년 이상 근로계약', 'Contract of 2+ years at KRW 26 million a year or more', 'jobs'),
      ...(now && now < 120 ? [row('bonus', 'korean-up', 'TOPIK 4급이면 한국어 만점 120점', 'TOPIK 4 gives the full 120 Korean points', 'topik')] : []),
      row('bonus', 'certificate', '일하는 분야의 기능사 자격 가점 20점 (용접 · 지게차 · 전기 등)', 'Craftsman certificate in your field: 20 points (welding, forklift, electrical and others)', 'qnet')];
  },
  'region-f2r': (v) => {
    const deg = v.degree !== null && DEG[v.degree] >= 1 && v.degreePlace === 'kr';
    return [v.stage === 'e9' ? check('stage', 'E-9·E-10은 바로 신청할 수 없고 E-7-4(R) 등을 먼저 거쳐요. H-2는 지자체 공고의 허용 자격을 확인하세요.', 'E-9 and E-10 cannot switch directly and must transition (e.g., E-7-4/R) first. For H-2, check local government eligibility notices.')
      : v.stage === 'abroad' ? row('need', 'stage', '한국에서 공부하거나 일하는 단계', 'Study or work in Korea first', 'study') : check('stage', '지금 체류자격에서 바꿀 수 있는지', 'Whether you can change from your current status'),
    korean(v, 3),
    deg ? check('degree', '국내 학위(D-2 과정 국내 2년 이상 체류 취득 여부 확인)', 'Korean degree: check it was earned with 2+ years in Korea on D-2') : check('degree', '국내 전문학사 이상, 또는 지역 생활임금 이상의 소득', 'Korean associate degree or higher, or income at the regional living wage'),
    check('recommend', '광역지자체장 추천서', 'Recommendation from the provincial government'),
    check('region', '추천 지역에서 5년 이상 살거나 일할 계획', 'Plan to live or work in that region for 5+ years'),
    ...(v.topik === 3 ? [row('bonus', 'korean-up', 'TOPIK 4급 권장', 'TOPIK 4 is suggested', 'topik')] : [])];
  },
  'tech-e71': (v) => {
    const d = v.degree;
    const deg = d === null ? check('degree', '관련 학위나 경력', 'Related degree or experience', 'study')
      : d === 'master' ? check('degree', '석사 전공이 직무와 이어지는지', 'Whether your master’s relates to the job')
        : d === 'bachelor' ? (v.degreePlace === 'kr' ? check('degree', '국내 학사로 되는 직종인지', 'Whether the job accepts your Korean bachelor’s') : check('degree', '관련 학사와 경력 1년', 'Related bachelor’s plus 1 year of experience'))
          : d === 'associate' && v.degreePlace === 'kr' ? check('degree', '국내 전문학사의 경력 면제가 되는 직종인지', 'Whether the job waives experience for your Korean associate degree')
            : check('degree', '학사 이상·관련 경력 또는 관련 분야 경력 5년 이상 확인', 'Check: bachelor’s or higher with related experience, or 5+ years of related experience');
    return [['d2', 'd10', 'e7'].includes(v.stage) ? row('met', 'stage', '유학 · 구직 · 취업 상태', 'D-2, D-10 or E-7 status') : check('stage', '지금 상태에서 E-7-1로 가는 절차', 'How to reach E-7-1 from your current status'),
      deg, check('job', '직무가 맞는 고용계약, 연 3,112만 원 이상', 'Matching job contract at KRW 31.12 million a year or more', 'jobs'), korean(v, 4, true)];
  },
  // 학년과 졸업 예정은 묻지 않으므로 유학(D-2)만으로 채운 칸이라 하지 않는다.
  'grad-d10': (v) => [v.stage === 'd2' ? check('stage', '유학(D-2) 상태 — 졸업 예정·졸업 요건 확인', 'D-2 student — confirm graduation eligibility')
    : stageRow(v, ['d10'], '졸업을 앞둔 유학(D-2)이나 구직(D-10) 상태', 'D-2 near graduation, or D-10 status'),
    v.degreePlace === 'abroad' && DEG[v.degree] >= 2 ? check('degree', '국내 졸업 또는 국외 학사 일반 점수제 요건 확인', 'Check: Korean graduation, or the general points system for an overseas bachelor’s or higher')
      : krDegree(v, 1, '국내 전문학사 이상 졸업', 'Graduated with a Korean associate degree or higher'),
    check('within3', '점수제 면제: 졸업 3년 이내인지 확인', 'Points exemption: check graduation within 3 years'),
    v.degreePlace === 'abroad' && v.degree !== 'high' ? D10_POINTS()
      : (v.topik ?? 0) >= 4 ? row('met', 'korean', '유효한 TOPIK 4급 이상 (발표일 2년 이내)', 'Valid TOPIK 4 or above (result within 2 years)')
      : (v.kiip ?? 0) >= 4 ? row('met', 'korean', 'KIIP 4단계 이수(중간평가 합격) 또는 사전평가 5단계 배정', 'KIIP level 4 completed (interim test passed), or placed in level 5 by the pre-test')
        // 면제는 국내 졸업자만이라, 국내 학위를 고른 사람에게만 채울 칸으로 센다.
        : !(v.degreePlace === 'kr' && DEG[v.degree] >= 1) ? D10_POINTS()
        : row(!v.topik && !v.kiip ? 'check' : 'need', 'korean', '유효한 TOPIK 4급 이상, KIIP 4단계 이수 또는 사전평가 5단계 배정. 없으면 점수제 확인', 'Valid TOPIK 4 or above, KIIP level 4 completed, or pre-test placement in level 5. Otherwise check the points system', 'topik')]
};
export const NEXT_STEPS = deepFreeze({
  topik: { ...B('TOPIK 일정 확인하고 한국어 급수 올리기', 'Check TOPIK dates and raise your level'), url: SRC.topik.url },
  kuksiwon: { ...B('한국보건의료인국가시험원(국시원)에서 요양보호사 시험 일정 보기', 'See care exam dates'), url: SRC.kuksiwon.url },
  qnet: { ...B('Q-net에서 기능사 시험 확인하기', 'Check craftsman exams on Q-net'), url: SRC.qnet.url },
  hikorea: { ...B('하이코리아에서 최신 조건 확인하기', 'Check the latest conditions on HiKorea'), url: SRC.hikorea.url },
  socinet: { ...B('사회통합정보망에서 단계 확인하기', 'Check your level on the Social Integration Network'), url: SRC.socinet.url },
  study: { ...B('Study in Korea에서 학위 과정 보기', 'See degree programs on Study in Korea'), url: SRC.study.url },
  jobs: { ...B('PATH에서 채용 공고 보기', 'See job listings in PATH'), page: 'explore' }
});

function diagnoseTrack(track, v) {
  const rows = RULES[track.id](v), met = rows.filter((r) => r.status === 'met'), gaps = rows.filter((r) => r.status === 'need' || r.status === 'check'), bonus = rows.filter((r) => r.status === 'bonus');
  const first = gaps.find((r) => r.status === 'need') || gaps[0] || bonus[0];
  return { id: track.id, track, met, gaps, bonus, metCount: met.length, totalCount: met.length + gaps.length, fit: met.length / (met.length + gaps.length), next: NEXT_STEPS[first?.next || 'hikorea'] };
}
/** 상태 · 급수 · 학력을 아직 하나도 고르지 않았는지. 이때는 칸 수를 결과처럼 보이지 않는다. */
export const isLadderEmpty = (v) => [v.stage, v.topik, v.kiip, v.degree].every((x) => x === null);
/** 고른 값으로 다섯 길의 채운 칸과 남은 칸을 센다. 순위나 합격 가능성을 내지 않는다. */
export function diagnoseCareerLadder(input) {
  const v = normalizeLadder(input), tracks = CAREER_TRACKS.map((t) => diagnoseTrack(t, v));
  return { input: v, tracks, selected: tracks.find((t) => t.id === v.trackId), kiip: kiipFromTopik(v.topik), notice: LADDER_NOTICE };
}

/* ── 내 기록 한 장 ── */
export const RECORD_FIELDS = deepFreeze([
  { key: 'name', ...B('이름', 'Name'), max: 60 }, { key: 'nationality', ...B('국적', 'Nationality'), max: 40 }, { key: 'stage', ...B('현재 상태', 'Current status') },
  { key: 'topik', ...B('한국어능력시험(TOPIK)', 'TOPIK') }, { key: 'kiip', ...B('사회통합프로그램(KIIP)', 'KIIP') }, { key: 'degree', ...B('학력', 'Education') },
  { key: 'certificates', ...B('자격증', 'Certificates'), max: 120 }, { key: 'targetTrack', ...B('희망 분야', 'Target field') }, { key: 'region', ...B('희망 지역', 'Preferred region'), max: 60 }, { key: 'practiceNote', ...B('준비한 것', 'What I have prepared'), max: 300 }
]);
export const RECORD_KEYS = RECORD_FIELDS.map((f) => f.key);
/** 처음에 고른 것: 이름과 국적은 본인이 직접 켠다. */
export const DEFAULT_RECORD_KEYS = deepFreeze(['stage', 'topik', 'degree', 'targetTrack']);
export const RECORD_NOTE = deepFreeze(B('본인이 직접 적은 내용이에요. 기관이 확인한 증명서가 아니에요.', 'Written by the holder. Not a certificate verified by any institution.'));

// 날짜(2026-12-04 · 2024.03), 그 범위(2024-2026 · 2026.03~06), 학점(3.85/4.50). 번호 덩어리의 앞이나 뒤에 빈칸이나 괄호로 떨어져 있을 때만 남긴다.
// 한국어 날짜(2025. 12. 04.)는 마침표 뒤에 빈칸이 하나 올 수 있다.
const DAY = '(?:19|20)\\d{2}(?:(?:[-/]|\\.\\s?)(?:0?[1-9]|1[0-2])(?:(?:[-/]|\\.\\s?)(?:0?[1-9]|[12]\\d|3[01]))?)?';
const RANGE = `${DAY}(?:\\.?\\s?[-~\\u2010-\\u2015]\\s?${DAY}|\\.?\\s?[~\\u2013]\\s?(?:(?:0?[1-9]|1[0-2])(?:/|\\.\\s?))?(?:0?[1-9]|[12]\\d|3[01]))?`;
// 가운뎃점. 전화번호를 나눌 때도, 날짜를 늘어놓을 때(2023·2024)도 쓴다.
const DOT = '\\u00B7\\u2022\\u30FB';
const DATE_LIST = new RegExp(`^${RANGE}(?:\\.?\\s?[${DOT}]\\s?${RANGE})+$`);
const SCORE = '[0-4]\\.\\d{1,2}(?:\\s?/\\s?[45](?:\\.\\d{1,2})?)?';
const LEAD_DATE = new RegExp(`^(?:${RANGE}|${SCORE})(?=\\.?(?:[\\s()]|$))\\.?[\\s()]*`), TAIL_DATE = new RegExp(`(?:^|[\\s()${DOT}]+)${RANGE}$`);
const NUMBER_RUN = /([A-Za-z]{0,2})(\+?\d(?:[\s().~/\u00B7\u2022\u30FB\u2010-\u2015\u2212-]*\d){6,})/g;
const digits = (s) => s.replace(/\D/g, '').length;
function hideRun(run, mask) {
  if (DATE_LIST.test(run)) return run;
  let head = '', tail = '', core = run, m;
  while (core && (m = LEAD_DATE.exec(core))) { head += m[0]; core = core.slice(m[0].length); }
  // 뒤의 날짜는 앞이 온전한 번호(아홉 자리 이상, 가린다)이거나 급수 같은 한두 자리 수일 때만 떼어 낸다.
  // 연도 네 자리만 있으면 전화번호 뒷자리일 수 있어 온전한 번호 뒤에서도 떼지 않는다.
  while (core && (m = TAIL_DATE.exec(core))) {
    const rest = core.slice(0, m.index);
    if (!((digits(rest) >= 9 && digits(m[0]) > 4) || /^[1-9]\d?$/.test(rest))) break;
    tail = m[0] + tail; core = rest;
  }
  return head + (digits(core) >= 7 ? mask : core) + tail;
}
// 여러 나라의 여권번호. 영문과 숫자가 섞인 꼴이라 E-7-2, D-10, TOPIK4 같은 짧은 코드는 걸리지 않는다.
const PASSPORTS = [/\d{2}[A-Za-z]{2}\d{5}/, /[A-Za-z]\d{3}[A-Za-z]\d{4}/, /[A-Za-z]{2}\d{2}[A-Za-z]\d{4}/, /\d[A-Za-z]\d{7}/]
  .map((r) => new RegExp(`()${r.source}(?!\\d)`, 'g'));
// 글자 뒤보기는 옛 iOS Safari에서 파일 전체가 열리지 않으므로, 앞 글자를 묶음으로 받아 되돌려 준다.
PASSPORTS.push(/(^|[^A-Za-z0-9])[A-Za-z]{1,2}\d{6,9}(?!\d)/g);
/** 자유 글에 섞인 전자우편과 긴 번호(전화 · 여권 · 등록번호)를 가린다. 홀로 선 날짜와 연도 범위는 남긴다. */
export function hideContacts(text, lang = 'ko') {
  const mask = lang === 'en' ? '[hidden]' : '[가림]';
  const plain = PASSPORTS.reduce((t, re) => t.replace(re, (_, before) => before + mask), String(text ?? '').normalize('NFKC').replace(/[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g, mask));
  return plain
    .replace(NUMBER_RUN, (_, letters, run) => { const out = hideRun(run, mask); return out.startsWith(mask) ? out : letters + out; });
}
const flat = (s, max) => [...String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
const FREE = new Set(['name', 'nationality', 'certificates', 'region', 'practiceNote']);
function valueOf(record, key, lang) {
  const P = (o) => (o ? (lang === 'en' ? o.en : o.ko) : ''), f = RECORD_FIELDS.find((x) => x.key === key);
  if (FREE.has(key)) return hideContacts(flat(typeof record[key] === 'string' ? record[key] : '', f.max), lang);
  const v = normalizeLadder(record);
  if (key === 'stage') return P(STAGES.find((x) => x.id === v.stage));
  if (key === 'topik') return v.topik === null ? '' : v.topik === 0 ? P(B('급수 없음', 'No level yet')) : P(B(`${v.topik}급`, `Level ${v.topik}`));
  if (key === 'kiip') return v.kiip === null ? '' : v.kiip === 0 ? P(B('이수 단계 없음', 'None completed')) : P(B(`${v.kiip}단계 수준 (이수 또는 사전평가)`, `Level ${v.kiip} (completed or placement test)`));
  if (key === 'degree') { const d = P(DEGREES.find((x) => x.id === v.degree)), p = P(DEGREE_PLACES.find((x) => x.id === v.degreePlace)); return d && p && v.degree !== 'high' ? `${d} (${p})` : d; }
  const t = CAREER_TRACKS.find((x) => x.id === record.targetTrack);
  return t ? `${P(t)} (${t.visa})` : '';
}
/** 고른 항목만 담은 한 장. 정해진 열 칸 밖의 값(전화 · 전자우편 · 여권번호 등)은 받지 않는다. */
export function buildCareerOnePager(record, selectedKeys, lang = 'ko') {
  const r = record && typeof record === 'object' ? record : {}, en = lang === 'en', keys = Array.isArray(selectedKeys) ? selectedKeys : [];
  const rows = RECORD_FIELDS.filter((f) => keys.includes(f.key)).map((f) => ({ key: f.key, label: en ? f.en : f.ko, value: valueOf(r, f.key, en ? 'en' : 'ko') })).filter((x) => x.value);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '', title = en ? 'My record' : '내 기록 한 장', note = en ? RECORD_NOTE.en : RECORD_NOTE.ko, code = date ? `${en ? 'Prepared' : '작성일'} ${date}` : '';
  const plainText = [title, date ? `${en ? 'Prepared' : '작성일'}: ${date}` : '', ...rows.map((x) => `${x.label}: ${x.value}`), note].filter(Boolean).join('\n');
  return { title, date, code, rows, note, plainText };
}
