// WORLD 말하기 피드백 「소리가 바뀌는 곳」(2026-12-04): 받아 적은 학생 말에서 글자와 소리가 달라지는 곳을 표준 발음 규칙으로 골라 보인다.
// · 규칙은 tools/lib/한글표기.js 발음으로()와 같은 낱말 안 규칙이다(표준 발음법 제5항 다만 1 · 3, 제9~20항, 제23항). 두 결과가 같은지는
//   tests/world-pronunciation.test.mjs가 낱말 묶음으로 대 본다. 띄어 쓴 낱말 사이에는 규칙을 걸지 않는다.
// · 학생의 실제 발음은 판정하지 않는다. 소리를 듣지 않고 받아 적은 글만 보므로 「이렇게 소리 나요」만 말하고, 맞고 틀림은 학생이 자기 녹음으로 듣는다.
// · 글자만 보고는 소리를 알 수 없는 자리가 있다: 사잇소리와 한자어 된소리(물고기[물꼬기] · 성격[성껵]), ㄴ 첨가(서울역[서울력]), 절음(맛없다[마덥따]),
//   어간 된소리(앉고[안꼬]), 겹받침 예외(읽고[일꼬]), 조사 의. 그 자리는 넘지 않고 확실한 낱말만 보인다. 틀린 소리를 보이느니 안 보인다.

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
// 받침 대표음 7(한글표기.js 대표표와 같다).
const REP = {
  '': '', ㄱ: 'ㄱ', ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ', ㄴ: 'ㄴ', ㄵ: 'ㄴ', ㄶ: 'ㄴ',
  ㄷ: 'ㄷ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ', ㅌ: 'ㄷ', ㅎ: 'ㄷ', ㄹ: 'ㄹ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ',
  ㅁ: 'ㅁ', ㄻ: 'ㅁ', ㅂ: 'ㅂ', ㅍ: 'ㅂ', ㄿ: 'ㅂ', ㅄ: 'ㅂ', ㅇ: 'ㅇ',
};
const TENSE = { ㄱ: 'ㄲ', ㄷ: 'ㄸ', ㅂ: 'ㅃ', ㅅ: 'ㅆ', ㅈ: 'ㅉ' };
const CLUSTER_LINK = { ㄳ: ['ㄱ', 'ㅆ'], ㄵ: ['ㄴ', 'ㅈ'], ㄺ: ['ㄹ', 'ㄱ'], ㄻ: ['ㄹ', 'ㅁ'], ㄼ: ['ㄹ', 'ㅂ'], ㄽ: ['ㄹ', 'ㅆ'], ㄾ: ['ㄹ', 'ㅌ'], ㄿ: ['ㄹ', 'ㅍ'], ㅄ: ['ㅂ', 'ㅆ'] };
const ASP = { ㄱ: 'ㅋ', ㄲ: 'ㅋ', ㅋ: 'ㅋ', ㄳ: 'ㅋ', ㄷ: 'ㅌ', ㅅ: 'ㅌ', ㅆ: 'ㅌ', ㅌ: 'ㅌ', ㅈ: 'ㅊ', ㅊ: 'ㅊ', ㅂ: 'ㅍ', ㅍ: 'ㅍ', ㅄ: 'ㅍ' };
const CLUSTER_ASP = { ㄺ: ['ㄹ', 'ㅋ'], ㄵ: ['ㄴ', 'ㅊ'], ㄼ: ['ㄹ', 'ㅍ'] };

/** 짚는 규칙. 화면 글은 speaking.fb.sound.rule.<이름>(world-strings.mjs). 앞일수록 먼저 고른다. */
export const SOUND_RULES = Object.freeze(['nasal', 'rn', 'liquid', 'tense', 'aspirate', 'palatal', 'h', 'hs', 'link', 'yeo', 'ui']);
/** 규칙 설명의 값 자리({giyeok})에 넣는 글자. 영어 · 몽골어 글 표에는 한글을 적지 않는다(brand-opening/qa/world-lang.test.mjs). */
export const SOUND_LETTERS = Object.freeze({
  giyeok: 'ㄱ', nieun: 'ㄴ', digeut: 'ㄷ', rieul: 'ㄹ', mieum: 'ㅁ', bieup: 'ㅂ', siot: 'ㅅ', ieung: 'ㅇ', jieut: 'ㅈ', chieut: 'ㅊ',
  kieuk: 'ㅋ', tieut: 'ㅌ', pieup: 'ㅍ', hieut: 'ㅎ', ssangsiot: 'ㅆ', ssangjieut: 'ㅉ', eo: 'ㅓ', yeo: 'ㅕ', ui: 'ㅢ', i: 'ㅣ',
  syllableI: '이', syllableHi: '히',
});

const split = ch => {
  const c = ch.codePointAt(0) - 0xac00;
  return { cho: CHO[Math.floor(c / 588)], jung: JUNG[Math.floor((c % 588) / 28)], jong: JONG[c % 28] };
};
const join = s => String.fromCodePoint(0xac00 + CHO.indexOf(s.cho) * 588 + JUNG.indexOf(s.jung) * 28 + JONG.indexOf(s.jong));

// 낱말 안 경계 하나(한글표기.js 경계()와 같은 갈래). a의 받침과 b의 첫소리를 바꾸고 규칙 이름을 돌려준다.
// 받침이 대표음으로만 바뀐 경계(앞치마[압치마])는 짚지 않으므로 이름이 없다.
function boundary(a, b) {
  const F = a.jong, I = b.cho;
  if (!F) return null;
  if (I === 'ㅇ') {
    if (F === 'ㅇ') return null;
    if (F === 'ㅎ' || F === 'ㄶ' || F === 'ㅀ') {
      a.jong = '';
      if (F === 'ㄶ') b.cho = 'ㄴ';
      if (F === 'ㅀ') b.cho = 'ㄹ';
      return 'h';
    }
    if (b.jung === 'ㅣ' && (F === 'ㄷ' || F === 'ㅌ' || F === 'ㄾ')) {
      if (F === 'ㄾ') { a.jong = 'ㄹ'; b.cho = 'ㅊ'; } else { a.jong = ''; b.cho = F === 'ㄷ' ? 'ㅈ' : 'ㅊ'; }
      return 'palatal';
    }
    if (CLUSTER_LINK[F]) { [a.jong, b.cho] = CLUSTER_LINK[F]; return 'link'; }
    a.jong = '';
    b.cho = F;
    return 'link';
  }
  if (I === 'ㅎ') {
    if (CLUSTER_ASP[F]) { [a.jong, b.cho] = CLUSTER_ASP[F]; return 'aspirate'; }
    if (ASP[F]) {
      a.jong = '';
      b.cho = ASP[F];
      if (F === 'ㄷ' && b.jung === 'ㅣ') { b.cho = 'ㅊ'; return 'palatal'; }
      return 'aspirate';
    }
    a.jong = REP[F];
    return null;
  }
  if (F === 'ㅎ' || F === 'ㄶ' || F === 'ㅀ') {
    const rest = F === 'ㅎ' ? '' : F === 'ㄶ' ? 'ㄴ' : 'ㄹ';
    if (I === 'ㄱ' || I === 'ㄷ' || I === 'ㅈ') { a.jong = rest; b.cho = ASP[I]; return 'aspirate'; }
    if (I === 'ㅅ') { a.jong = rest; b.cho = 'ㅆ'; return 'hs'; }
    if (I === 'ㄴ') {
      a.jong = rest || 'ㄴ';
      if (rest === 'ㄹ') { b.cho = 'ㄹ'; return 'liquid'; }
      // 않는[안는]: ㄶ 뒤 ㄴ에서는 ㅎ만 소리 나지 않는다(표준 발음법 제12항 3 붙임). 놓는[논는]은 ㅎ이 [ㄴ]으로 바뀐다.
      return rest === 'ㄴ' ? 'h' : 'nasal';
    }
  }
  let R = REP[F], J = I, tag = null;
  if ((J === 'ㄴ' || J === 'ㅁ') && (R === 'ㄱ' || R === 'ㄷ' || R === 'ㅂ')) { R = { ㄱ: 'ㅇ', ㄷ: 'ㄴ', ㅂ: 'ㅁ' }[R]; tag = 'nasal'; }
  if (J === 'ㄹ') {
    if (R === 'ㄴ') { R = 'ㄹ'; tag = 'liquid'; }
    else if (R === 'ㅁ' || R === 'ㅇ') { J = 'ㄴ'; tag = 'rn'; }
    else if (R === 'ㄱ' || R === 'ㅂ') { J = 'ㄴ'; R = R === 'ㄱ' ? 'ㅇ' : 'ㅁ'; tag = 'rn'; }
  }
  if (R === 'ㄹ' && J === 'ㄴ') { J = 'ㄹ'; tag = 'liquid'; }
  if ((R === 'ㄱ' || R === 'ㄷ' || R === 'ㅂ') && TENSE[J]) { J = TENSE[J]; tag = 'tense'; }
  a.jong = R;
  b.cho = J;
  return tag;
}

// 낱말 하나를 소리 나는 대로 바꾼다: {sound, tags(경계마다 규칙 이름 또는 null), vowels(음절마다 'yeo' · 'ui' 또는 null)}.
function analyse(word) {
  const s = [...word].map(split);
  const tags = [];
  for (let i = 0; i + 1 < s.length; i++) tags.push(boundary(s[i], s[i + 1]));
  if (s.length) s[s.length - 1].jong = REP[s[s.length - 1].jong];
  const orig = [...word].map(split);
  const vowels = s.map((x, j) => {
    if ((x.cho === 'ㅈ' || x.cho === 'ㅉ' || x.cho === 'ㅊ') && x.jung === 'ㅕ') { x.jung = 'ㅓ'; return 'yeo'; }
    // 자음 뒤 ㅢ는 원래 글자에 자음 첫소리가 있을 때만 짚는다. 받침이 넘어와 생긴 ㅢ는 조사 「의」일 수 있다.
    if (x.cho !== 'ㅇ' && x.jung === 'ㅢ') { x.jung = 'ㅣ'; return orig[j].cho !== 'ㅇ' ? 'ui' : null; }
    return null;
  });
  return { sound: s.map(join).join(''), tags, vowels };
}

/** 낱말(띄어 쓴 덩이) 하나의 표준 발음. 한글 음절 밖 글자는 그대로 둔다. */
export function pronounce(text) {
  return String(text ?? '').normalize('NFC').replace(/[가-힣]+/g, word => analyse(word).sound);
}

// ── 확실한 경계만 보인다 ──
// 글자만 보고는 표준 발음을 알 수 없는 경계가 있다. 그 경계는 넘지 않고, 소리를 모르는 음절은 조각에 넣지 않는다.
const NEXT = 1; // 뒤 음절의 첫소리를 모른다(된소리 · ㄴ 첨가일 수 있다: 성격[성껵], 중앙역[중앙녁])
const PREV = 2; // 앞 음절의 끝소리를 모른다(절음 · ㄴ 첨가일 수 있다: 옷 안[오단], 색연필[생년필])
const BOTH = NEXT | PREV;

const list = text => new Set(text.trim().split(/\s+/));
const letters = text => new Set(text);

// 소리를 하나씩 확인한 두 음절: 이 사이는 낱말 어디서나 규칙 그대로다(된소리 · ㄴ 첨가 · 절음이 없다).
const SURE = list(`
  시간 어가 어갈 어간 어갑 아가 아갈 아간 아갑 나가 나갑 라갑 려갑 져가 져갑 져갈 져간 어감 다가 어집 아집 워집 해집 빠집 이것 저것 그것 무것 한가 연스 면서 년밖 명밖 번밖 원밖
  는데 은데 인데 던데 한데 는지 은지 인지 던지 한지 은가 인가 는가 든지 는다
  결과 중간 관계 연구 중급 발급 난달 난번 만두 침대 반대 정도 일부 전부 정보 동생 장소 검색 란색 간색 인상 봉사 순서 연장 전기 전자 농장 다발 휴가 마당 능력
  체국 이블 류장 차장 물관 술관 진관 혼식 장실 용실 동실 거장 장고 동장 린이 장료 래방 송국 통령`);
// 낱말 머리에서만 확실한 말: 영수증과 접수증[접쑤쯩], 사장과 감사장[감사짱], 활용해요[화룡해요]와 생활용품[생활룡품]. 세 음절로 적은 말은 그 끝까지 확실하다.
const HEAD = list(`
  기간 야간 가격 자격 체격 규격 외국 미국 태국 모국 조국 귀국 고국 다국 고급 초급 지급
  배달 메달 이달 개발 이발 가방 주방 지방 이불 지불 새벽 로봇 세상 이상 예상 대상 계속 지속 고속 소속 교수 가수 우수 영수
  시장 사장 과장 고장 화장 포장 회장 교장 매장 서점 지점 매점 모집 고집 수집 뒤집
  어긋 까닭 지갑 예방 세수 사과 유적 바닷 이삿 거짓 어젯 가볍 어둡 아쉽 가슴
  한국 중국 영국 전국 천국 민국 인간 순간 공간 생각 감각 관객 승객 건강 변경 안경 환경 풍경 신경 발견 편견 참견 연결 종결 전공 성공 항공 관광 단계 설계 통과
  현관 상관 친구 농구 출구 궁금 현금 벌금 송금 방금 등급 긴급 월급 응급 출근 당근 얼굴 한글 달걀 장갑 동갑 반갑 즐거 즐겁 즐기 생기 알겠 칼국 삼겹 불고 감기 일기 연기 경기 공기 용기 딸기 종교 물건 몽골
  정답 응답 농담 상담 전달 언덕 감독 중독 단독 운동 행동 감동 명동 중등 평등 간단 판단 진단 순두 군대 현대 동대 남대 움직 망설
  신발 출발 선배 담배 냄비 준비 경비 갈비 공부 안부 신부 농부 남부 심부 일본 원본 한번 당번 한복 반복 행복 양복 중복 경복 방법 충분 신분 성분 인분 환불 절반 일반 전반 완벽 절벽 남북 변별 민박 생방 활발
  선생 인생 평생 감사 인사 청소 방송 전시 잠시 당시 음식 한식 양식 중식 분식 간식 형식 방식 상식 정식 인식 점심 중심 관심 안심 진심 양심 침실 병실 생선 동선 풍선 연습 강습 풍습 친숙 단순 한숨 등산 남산 생산 염색 은색 홍색 흰색 참석 분석 연설 전설 건설 정신 긴장 항상 영상 정상 상상 증상 성질 몸살
  빨간 냉동 설거 쌀국 인삼 홍삼 한강 흥분 검사 광고 궁전 금지 등장 명단 분실 삼십 선수 성실 손자 승진 신선 용서 잔디 장식 정각 정거 정직 존경 존댓 진지 찬성 참가 현재 혼잡
  문장 공장 통장 냉장 간장 된장 현장 김장 심장 운전 안전 완전 동전 환전 충전 정전 친절 명절 품절 관절 만족 민족 충족 짐작 동작 창작 편집 면접 견적 흔적 문제 언제 형제 경제 남자 혼자 감자 환자 먼저 편지 반지 인정 안정 긍정 감정 검정 판정 점점 상점 보존 줄줄
  없애 없앴 없앤 없앨
  정류 음료 종로 강릉 심리 정리 장래 경력 승리 동료 종료 음력 양력 명령 공룡 생략 경로 통로 등록 목록 맥락 입력 협력 압력 독립 국립 성립 격려 확률 법률 합리 식량 학력 착륙 석류 박람
  필요 중요 확인 할인 본인 원인 군인 연인 상인 승인 번역 직역 통역 영역 운영 촬영 반영 환영 상영 경영 활용 인용 복용 적용 전용 관용 공용 식용 형용 절약 만약 한약 책임 담임 신입 참여 급여 공연 출연 금연 흡연 당연 공유 석유 권유 영양 심야 생일 평일 종일 당일 독일 통일 동일 종이 놀이 풀이
  연락 관리 관련 편리 권리 논리 분리 원래 본래 훈련 난로 완료 진료 한라 전라 신랑 신뢰 연령 한류 반려 곤란 혼란 논란 언론 원리 진리 인류 분류 원료 연료
  영수증 백화점 음료수 출연자 책임지 오전반`);
// 모음 뒤에서 된소리가 나지 않는 음절(하고 · 사진 · 도서관). 여기 없으면 사건[사껀] · 치과[치꽈] 같은 말일 수 있다.
const AFTER_VOWEL = list(`고 다 지 게 도 서 자 기 거 겠 구 든 던 시 십 습 죠 져 줘 봐 저 더 데 겁 싶 실 셔 셨 세요 잖 밖
  각 객 개 견 결 계 경 곤 공 관 교 근 금 단 답 담 대 덕 독 동 두 듬 듯 듣 등 디 득 바 박 반 밭 배 백 버 번 변 별 보 복 본 볼 봄 봅 부 북 분 비
  사 산 색 생 석 선 설 소 송 술 숙 스 슬 슷 식 신 심 작 잡 전 절 정 제 족 준 주 진 질 짐`);
// 모음 · 울림소리 뒤에서 된소리가 나지 않는 들다 · 되다 · 받다 · -기다 꼴과 「들」(만들다 · 걱정돼요 · 생겼어요 · 사람들).
const AFTER_ANY = letters('들드듭되돼됐된될됩받봤줬졌갔뒀겼겨');
// 받침 뒤의 「이 · 인」이 조사, 서술격 조사, 접미사인 때(책이에요 · 떡볶이를 · 한국인은). 그 밖에는 ㄴ 첨가일 수 있다(솜이불 · 첫인상).
const AFTER_I = letters('에야고라랑나니면지었였세셨십시신네죠던든어며여다요서거기긴게도는란가를와로만까자므겠더군구잖래냐듯');
const AFTER_IN = letters('이은을도과들에만한인데지가의');
// 뒤에 어떤 말이 오느냐에 따라 소리가 갈리는 받침: 옷이[오시]와 옷 안[오단]. 어미가 붙는 어간은 따로 적는다.
const SPLITS = letters('ㅅㅈㅊㅌㅋㅍㄲㄳㄵㄺㄻㄼㄽㄾㄿㅄ');
const STEM = letters('웃씻벗빗솟앗뺏찾맞잊늦맺찢짖젖낮꽂궂잦쫓좇같맡붙얕뱉짙흩높깊싶덮엎갚짚깎묶볶섞닦엮꺾낚겪없엾읽맑밝늙굵긁붉묽갉얽낡삶젊닮굶옮곪넓짧얇떫엷핥훑읊앉얹');
const PREFIX = letters('첫옛뒷윗헛홑햇풋못곧');
// 홀로 쓰면 첫소리가 된소리인 한 글자 말 뒤의 조사: 건(件)은[꺼는] · 과(科)입니다[꽈임니다] · 증(證)입니다[쯩임니다].
const ODD = list('건이 건은 건을 건에 건으 건인 건입 과입 증입');
// 자모 이름 끝 음절: 디귿이[디그시] · 키읔을[키으글].
const LETTER = letters('귿읒읓읔읕읖읗');
// ㄹ 뒤에서 첫소리가 된소리로 나는 말: 할 것입니다[할꺼심니다] · 갈 시간이[갈씨가니].
const AFTER_L = /^(?:것|겁|거[였잖]|수밖|듯|(?:줄|적|곳|시간|사람|생각|방법|계획)[이은을도에입인])/;

function vowelDoubt(a, F, b, jung, n, m) {
  const doubt = F === 'ㅇ' ? NEXT : BOTH;
  // 조사 「의」는 [ㅢ]로도 [ㅔ]로도 소리 난다.
  if (b === '의') return F === 'ㅇ' ? 0 : BOTH;
  if (PREFIX.has(a)) return BOTH;
  if ('ㅣㅑㅕㅛㅠㅒㅖ'.includes(jung)) {
    if (b === '이') return (!n || AFTER_I.has(n)) && !(n === '야' && m === '기') && !(a === '짓' && n === '기') && !(a === '밭' && n === '랑') ? 0 : doubt;
    if (b === '입') return n === '니' ? 0 : doubt;
    if (b === '인') return !n || AFTER_IN.has(n) ? 0 : doubt;
    if (b === '요') return n === '일' ? 0 : doubt;
    // 「이어」의 준말: 줄여서[주려서] · 높였어요[노펴써요]. 붙여[부처]는 구개음이 되고 십여 · 참여는 다른 말이다.
    if (b === '여' || b === '였') return 'ㄱㄲㄹㅍ'.includes(F) && (b === '였' || ((!n || '요서도야라다지'.includes(n)) && !'백억달월일살'.includes(a))) ? 0 : doubt;
    return b === '있' && (a === '맛' || a === '멋') ? 0 : doubt;
  }
  if (!SPLITS.has(F) || '을은에엔으읍'.includes(b)) return 0;
  return '아어았었음'.includes(b) && STEM.has(a) && !(a === '웃' && n === '른') && !(a === '젖' && n === '미') ? 0 : BOTH;
}

// 경계 i(chars[i]와 chars[i+1] 사이)에서 규칙만으로 알 수 없는 쪽. 0이면 boundary()의 소리가 표준 발음이다.
function doubtAt(chars, i) {
  const a = chars[i], b = chars[i + 1], n = chars[i + 2] || '', F = split(a).jong, { cho: I, jung } = split(b);
  if (SURE.has(a + b) || HEAD.has(chars.slice(0, i + 2).join(''))) return 0;
  if (!i && ODD.has(a + b)) return BOTH;
  if (I === 'ㅇ') return LETTER.has(a) ? BOTH : F && !'ㅎㄶㅀ'.includes(F) ? vowelDoubt(a, F, b, jung, n, chars[i + 3] || '') : 0;
  if (I === 'ㅎ') {
    // 꽂히다[꼬치다] · 밝히다[발키다]와 꽃하고[꼬타고] · 닭하고[다카고]가 갈린다. 닫혀[다처]는 여기 규칙이 못 본다.
    if (F && 'ㅈㅊㄵㄺㄼ'.includes(F)) return '히혀혔힌힐힘힙'.includes(b) ? 0 : BOTH;
    return F === 'ㄷ' && (b === '혀' || b === '혔') ? BOTH : 0;
  }
  // 밟다[밥따] · 넓죽하다[넙쭈카다] · 싫증[실쯩], 읽고[일꼬]와 닭과[닥꽈].
  if (a === '밟' || (a === '넓' && (b === '죽' || b === '둥')) || (a === '싫' && b === '증') || (F === 'ㄺ' && I === 'ㄱ')) return BOTH;
  // 받침 뒤 ㄹ은 확인한 낱말만 본다: 신라[실라] · 의견란[의견난] · 원룸.
  if (I === 'ㄹ') return F && F !== 'ㄹ' ? BOTH : 0;
  if (!TENSE[I] || (F && ('ㅎㄶㅀ'.includes(F) || 'ㄱㄷㅂ'.includes(REP[F])))) return 0;
  if (AFTER_ANY.has(b)) return 0;
  if (!F && (AFTER_VOWEL.has(b) || AFTER_VOWEL.has(b + n))) return 0;
  // 세 음절부터 「-적」은 ㄹ 뒤에서만(감동적과 현실적[현실쩍]), 「-ㄴ다 · -ㄴ대요」는 어간 신- · 안- 뒤에서만(한다와 껴안다[껴안따]) 된소리다.
  return i > 0 && ((b === '적' && F !== 'ㄹ') || (F === 'ㄴ' && (b === '다' || b + n === '대요') && !'신안'.includes(a))) ? 0 : NEXT;
}

// 이어 말하면 앞말 때문에 첫소리가 바뀌는 말은 그 자리에서 보이지 않는다. 끊어 말하면 제 소리지만 한 덩이로 말하는 일이 많다.
const COUNT = /^[이삼사오육구십백천만]*[일칠팔]$|[열덟]$/; // 열 살이에요[열싸리에요] · 십일 년이[시빌려니]
const ADNOMINAL = /^(?:[^잘]|.*(?:할|[먹읽입앉찾받있없]을))$/; // 살 집이[살찌비] · 먹을 밥이[머글빠비]. 「잘」은 부사다(잘 지냈어요).
function headMoves(before, word) {
  const end = before.slice(-1);
  if (!/[가-힣]/.test(end)) return /[0-9A-Za-z]/.test(end); // 숫자 뒤는 세는 말이다: 6 살이에요[여섣싸리에요]
  const F = REP[split(end).jong], { cho: I, jung } = split(word), lone = before.length < 2;
  if (!F) return false;
  if (I === 'ㅇ') {
    // 안 왔어요[아놔써요] · 무슨 요일에[무슨뇨이레] · 할 일이[할리리] · 서울 역에서[서울려게서] · 한복 입었어요[한봉니버써요]
    const y = 'ㅣㅑㅕㅛㅠㅒㅖ'.includes(jung);
    return (lone && (y || F !== 'ㅇ')) || (y && before === '무슨') || /^[일역][이은을도에입]/.test(word) || (/^[입읽][고어었는을으]/.test(word) && end !== '을');
  }
  if ('ㄱㄷㅂ'.includes(F)) return I === 'ㅎ' || I in TENSE;
  if (F === 'ㄹ' && I === 'ㄴ') return lone || COUNT.test(before);
  if (F === 'ㄹ' && I in TENSE) return COUNT.test(before) || ADNOMINAL.test(before) || AFTER_L.test(word);
  return F !== 'ㅇ' && /^달[이은을에]/.test(word); // 다음 달에[다음따레]
}

// 이어 말하면 뒷말 때문에 끝소리가 바뀌는 말: 떡국 먹고[떡꿍먹꼬] · 입학 후[이파쿠].
const tailMoves = (word, after) => 'ㄱㄷㅂ'.includes(REP[split(word.slice(-1)).jong] || '-') && /^[가-힣]/.test(after) && 'ㄴㄹㅁㅎ'.includes(split(after).cho);

// 조각이 끝나도 되는 자리: 조사 앞(숙제가의 숙제 · 식당보다의 식당)과 「-ㄹ게 · -ㄹ걸 · -ㄹ지 · -ㄹ수록」 앞(맡을게요의 맡을).
// 「가 · 과 · 도」는 낱말 끝에 있을 때만 조사로 본다. 「과」는 받침 뒤에, 「가」는 모음 뒤에 붙는다(학습효과의 과와 식당가의 가는 조사가 아니다).
function endsWell(last, next, more = '') {
  if (next === '들' || ['보다', '부터', '밖에'].includes(next + more)) return true;
  const closed = split(last).jong !== '';
  if (!more && (next === '도' || (next === '가' && !closed) || (next === '과' && closed && !'성통경안'.includes(last)))) return true;
  return '을할갈올볼될줄길킬힐칠낼'.includes(last) && ('게걸지'.includes(next) || next + more === '수록');
}

/**
 * 받아 적은 글에서 소리가 바뀌는 곳을 고른다. 돌려주는 줄: {written, sound, rule, rules, whole}.
 * written · sound는 같은 길이의 조각이다(낱말 전체이거나, 소리를 모르는 경계에서 끊은 쪽). rules는 그 조각에서 일어난 규칙 전부를
 * SOUND_RULES 차례로, rule은 그 첫째다. 낱말 차례대로 max개까지, 서로 다른 규칙을 먼저 고르고 같은 말의 다른 꼴(주말에 · 주말에는)은 뒤로 미룬다.
 */
export function soundSpots(text, { max = 3 } = {}) {
  // 띄어 쓴 덩이 하나가 온통 한글인 것만 본다. 숫자나 기호에 붙은 말은 앞이 잘린 말이다(2021년에 · 먹(?)었어요).
  const words = String(text ?? '').normalize('NFC').trim().split(/\s+/);
  const spots = [];
  const seen = new Set();
  words.forEach((raw, w) => {
    const word = (/^["'“‘「]?([가-힣]{2,})[^가-힣0-9A-Za-z]*$/.exec(raw) || [])[1];
    if (!word || headMoves(words[w - 1] || '', word) || (raw.endsWith(word) && tailMoves(word, words[w + 1] || ''))) return;
    const chars = [...word], last = chars.length - 1;
    const { sound, tags, vowels } = analyse(word);
    const heard = [...sound];
    const doubts = tags.map((_, i) => doubtAt(chars, i));
    let from = 0;
    for (let i = 0; i <= last; i++) {
      // 모르는 경계에서 끊는다.
      if (i < last && !doubts[i]) continue;
      let s = from, e = i;
      from = i + 1;
      // 첫소리나 끝소리를 모르는 음절은 뺀다. 소리가 옆 음절로 넘어간 경계에서는 끊을 수 없어, 바뀌지 않은 경계까지 물러선다.
      if (s > 0 && doubts[s - 1] & NEXT) do s++; while (s <= e && tags[s - 1]);
      if (e < last && doubts[e] & PREV) do e--; while (e >= s && tags[e]);
      // 그 자체로 말이 되는 조각만 보인다: 낱말 머리나 「하다 · 입니다」 꼴에서 시작하고(결정했어요의 했어요), 조사나 어미 앞에서 끝난다(숙제가의 숙제).
      if (e <= s || (s && !'하해했합한할함입'.includes(chars[s])) || (e < last && !endsWell(chars[e], chars[e + 1], chars[e + 2]))) continue;
      const found = new Set([...tags.slice(s, e), ...vowels.slice(s, e + 1)].filter(Boolean));
      const written = chars.slice(s, e + 1).join('');
      if (!found.size || seen.has(written)) continue;
      seen.add(written);
      const rules = SOUND_RULES.filter(r => found.has(r));
      spots.push({ written, sound: heard.slice(s, e + 1).join(''), rule: rules[0], rules, whole: s === 0 && e === last, at: w * 100 + s });
    }
  });
  // 서로 다른 규칙을 먼저, 그다음 남은 자리를 채운다. 이미 고른 말과 앞머리가 같은 말(주말에 · 주말에는)은 맨 뒤로 미룬다.
  // 보일 때는 다시 글 차례로 둔다.
  const picked = [];
  const rank = x => SOUND_RULES.indexOf(x.rule);
  const echoes = x => picked.some(p => p.written.startsWith(x.written) || x.written.startsWith(p.written));
  for (const r of SOUND_RULES) {
    if (picked.length >= max) break;
    const hit = spots.filter(x => x.rule === r && !echoes(x)).sort((x, y) => (y.whole - x.whole) || x.at - y.at)[0];
    if (hit) picked.push(hit);
  }
  const rest = spots.slice().sort((p, q) => (q.whole - p.whole) || rank(p) - rank(q) || p.at - q.at);
  for (const pass of [x => !echoes(x), () => true]) {
    for (const x of rest) {
      if (picked.length >= max) break;
      if (!picked.includes(x) && pass(x)) picked.push(x);
    }
  }
  return picked.sort((x, y) => x.at - y.at).map(({ written, sound, rule, rules, whole }) => ({ written, sound, rule, rules, whole }));
}
