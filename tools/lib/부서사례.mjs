import 성과 from './오리진성과.cjs';

// 다른 부서에 옮길 구체적인 방법만 편집해 둔다. 채택과 검수, 이용 결과는 판과 현재 보고로 매번 다시 확인한다.
// 과거의 자동화 키와 지금 그 일을 맡은 곳을 구분한다.
const 방법 = [
  ['261204-LIFE-study-cost-check', 'LIFE', '/study-abroad/check/', /유학|학교|대학|비용|견적|자격|준비표/,
    '짧은 질문으로 조건과 첫해 비용을 함께 확인한다.', '첫 화면에서 필요한 조건을 고른 뒤 다음 준비를 혼자 끝내는지 본다.'],
  ['261204-MARKETING-ad-fit-check', 'PULSE', '/studio/fit/', /의뢰|견적|가게|사장님|준비 메모|광고|요청문/,
    '네 가지 선택을 한 장의 준비 메모로 바꾼다.', '메모를 받은 사람이 설명을 다시 듣지 않고 다음 일을 시작하는지 본다.'],
  ['261210-ACADEMY-topik-mock-doors', 'LIFE', '/korean/', /TOPIK|모의시험|한국어|관용구|시험 달력/i,
    '소개를 읽던 자리에서 모의시험으로 바로 이어 준다.', '안내에서 시험까지 한 번에 도착하는지와 첫 문제를 푸는지를 나눠 센다.'],
  ['261206-ACADEMY-site-doors-to-try-screens', 'ACADEMY', '/ai/', /검색|유입|링크|소개 쪽|체험 화면|사전예약/,
    '이미 방문이 있는 소개 페이지에서 짧은 체험으로 연결한다.', '링크를 누른 수와 체험을 마친 수를 구분한다.'],
  ['261208-SHIFT-golden-task-benchmark', 'LABS', 'tools/SHIFT벤치마크.js', /비교|집계|점수|측정|채점|자동화|성과표|계약|매주/,
    '같은 과제와 기준을 고정하고 품질과 수정 시간을 함께 비교한다.', '두 방식에 같은 예시를 주고 다시 손본 시간과 빠진 조건을 기록한다.'],
];

const 담당 = 장 => {
  const 부서 = 장.머리.부서;
  if (부서 === 'SHIFT') return ['PRODUCTS','LABS'];
  if (부서 === 'MARKETING') return ['PULSE','오리진'];
  if (부서 === 'ARTIST' || 부서 === 'CONTENTS') return ['STUDIOS'];
  return [부서];
};

function 반영통과(기록, 시각) {
  const 끝 = 기록.filter(e => e.ms > 0 && e.ms <= 시각).at(-1);
  if (!끝 || 끝.상태 !== '반영됨') return null;
  const 검수 = 성과.검수집계([{ 기록: [끝] }], 끝.ms).전체;
  return 검수.첫통과 + 검수.수정통과 === 1 ? 끝 : null;
}

// 유입 경로를 여는 작업에는 도착 화면에서 나온 행동을 귀속하지 않는다.
const 직접측정 = new Set(['261204-LIFE-study-cost-check','261204-MARKETING-ad-fit-check']);
export function 사례모음(장들, 지금ms, 화면 = [], 결과 = []) {
  const 판 = new Map(장들.map(x => [x.id, x]));
  const 모음 = [];
  for (const [id, 부서, 근거, 조건, 방법글, 첫시험] of 방법) {
    const 장 = 판.get(id);
    if (장?.머리.상태 !== '반영됨' || !장.머리.결과?.includes(근거)) continue;
    const 끝 = 반영통과(장.기록, 지금ms);
    if (!끝) continue;
    const 웹 = 직접측정.has(id) && 화면.find(v => v.쪽 === 근거 && v.작업수 === 1 && v.상태 === '확장' &&
      v.측정일 >= 10 && v.방문 >= 성과.기준.최소방문 && v.행동 >= 성과.기준.최소핵심행동 &&
      v.행동 / v.방문 >= 성과.기준.확장전환율);
    const 확인 = 웹 && 결과.some(x => x.id === id && x.상태 === '반영됨' && x.판정 === '확장' && x.쪽 === 근거);
    모음.push({ 조건, 시각: 끝.ms, 당시반영: ms => 반영통과(장.기록, ms), 사례: { id, 부서, 근거, 방법: 방법글, 첫시험, 반영일: 끝.날,
      검수: 끝.덧말.검수, 이용: 확인 ? { 측정일: 웹.측정일, 방문: 웹.방문, 행동: 웹.행동 } : null } });
  }
  return 모음.sort((a,b) => Number(!!b.사례.이용) - Number(!!a.사례.이용) || b.시각 - a.시각);
}

export function 사례추천(모음, 목표, 장) {
  if (장?.머리.부서 === 'ALL') return [];
  return 모음.filter(({ 조건, 사례 }) => 조건.test(목표) && (!장 ||
    (장.id !== 사례.id && !담당(장).includes(사례.부서) && 장.머리.부서 !== 사례.id.split('-')[1])))
    .slice(0,2).map(x => x.사례);
}

// 실제 적용은 구현자가 남긴 명시적인 기록만 센다. 한 작업에서 같은 방법을 여러 번 써도 한 건이다.
export function 사례현황(모음, 예정, 장들, 시작, 지금ms) {
  const 기록 = new Map();
  for (const 장 of 장들) {
    const 이력 = 장.전체기록 ?? [];
    for (const [i,e] of 이력.entries()) {
      if (e.종류 !== '적음' || !(e.ms > 0 && e.ms <= 지금ms && e.날 >= 시작)) continue;
      const m = /^사례(적용|철회) ([a-zA-Z0-9-]+)(?: ([0-9a-f]{7,40}))?$/.exec(e.글 ?? '');
      if (!m) continue;
      const 원천 = 모음.find(x => x.사례.id === m[2]);
      if (!원천 || 장.머리.부서 === 'ALL' || 담당(장).includes(원천.사례.부서)
          || 장.머리.부서 === m[2].split('-')[1]) continue;
      const key = 장.id + '/' + m[2];
      if (m[1] === '철회') { 기록.delete(key); continue; }
      if (!m[3] || !원천.당시반영(e.ms)) continue;
      const 이후 = 이력.slice(i+1).filter(v => v.이전 === '검수중' && v.ms >= e.ms && v.ms <= 지금ms).at(-1);
      const 검수 = 이후 && 성과.검수집계([{ 기록: [이후] }], 지금ms).전체;
      기록.set(key, { 원본: m[2], 적용: 장.id, 근거커밋: m[3], 날짜: e.날, 상태: 장.머리.상태,
        통과후반영: 장.머리.상태 === '반영됨' && !!검수 && 검수.첫통과 + 검수.수정통과 === 1 });
    }
  }
  return { 방법수: 모음.length, 이용확인: 모음.filter(x => x.사례.이용).length,
    추천작업: 예정.filter(x => x.사례.length).length, 적용기록: [...기록.values()] };
}
