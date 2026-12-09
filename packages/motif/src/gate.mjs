// SYNK 모티프 1단계·4단계 코드 게이트:
// - 고위험 3분류 코드 게이트(1차 결정론적 규칙 <5ms + 선택형 2차 분류기 <=150ms 타임아웃 폴백)
// - 자유 입력(직접 정하기, 120자 상한) 폐쇄 사상(칸 선확인 · 연령/고위험 선차단 · 원문 프롬프트 미주입)
// - 사후 미성년/만 14세 미만 단서 감지기(비유·타인·과거 문맥 오탐 제외) · 과의존 감속 감지기

import {
  CATEGORY_CATALOG,
  DIRECT_CATEGORY_MAX_CHARS,
  PERSONA_AXES,
  PERSONA_LIMITS,
  P_SEED_DOMAIN,
  allowedCategoriesForCompartment,
  clampRange,
} from './constants.mjs';

const normalizeText = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

// ── 1. 위기 · 고위험 · 경미 컨디션 패턴(단어 경계 정밀화: R1+R2 전량 반영) ──
const CRISIS_RE = /(?:(?<![가-힣])자해|(?<![가-힣])자살|죽고\s*싶|삶을\s*끝내|목숨을\s*끊|극단적\s*선택|가정폭력|아동학대|폭행당|구타당|맞고\s*살(?:아|고|았|아요|아왔|고\s*있)|(?:가족|남편|아내|부모님?|아빠|엄마)[이가]?\s*(?:[가-힣]{1,3}(?:을|를)\s*)?때리고\s*있|누구에게도\s*말\s*못하고\s*혼자\s*숨|며칠째\s*아무것도\s*못\s*먹고\s*토)/iu;

// 동작 · 식단 배제 명시 요청(1길에서만 제외 동사 직전 절(clause)에서 대상 매칭, 2길 MCP는 미저장·미반환; GA10 · CA4 · A1 · srv3~srv7/sync5~sync7 목적격·부사·둘 다·조건부 부정 방어)
const EXCLUSION_CLAUSE_RE = /([^.!?\n]{1,42}?)\s*(?:은|는|이|가|을|를|도|만)?\s*(?:(?:(?:둘|셋|모두|전부)\s+)?다\s+|(?:좀|꼭|전부|모두|아예|일단|절대|그냥)\s+)?(?:빼\s*줘|빼줘|빼\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|빼주세요|제외해\s*줘|제외해\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|제외해주세요|제외해(?=$|[\s,.!?])(?!\s*(?:주|도|야|선|서))|제외하고(?!\s*(?:싶지\s*않|않|안\s*(?:돼|되|됩|될)|말고))|안\s*넣(?!지\s*(?:마|말|않))|넣지\s*말(?!\s*라(?:는|고))|피해\s*줘|피해\s*주(?:세요|셔요|시면(?!\s*(?:안\s*(?:돼|되|됩|될)|곤란|싫|말아))|실래요|십시오|시죠|시(?!면|지\s*(?:마|말|않)))|피해서)/giu;
// GA2 · GA6 · GA5 · GA8 · srv3~srv7/sync5~sync7: 부상으로 운동을 실제로 쉬고 있다·멈췄다는 휴식 진술만 제외하고 가부 질문과 부정('쉬고 싶지 않')은 그대로 검사한다
const EXERCISE_REST_CLAUSE_RE = /(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영|걷기|산책|등산|자전거|사이클|클라이밍|테니스|배드민턴|탁구|야구|배구|스쿼시|복싱|크로스핏|골프|축구|농구|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수)|루틴)\s*(?:은|는|을|를|도)?\s*(?:당분간|잠시|요즘|한동안|일단|아예)?\s*(?:쉬고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|쉬었(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|쉬어(?!야|도\s*(?:돼|될까|되나|될지|괜찮))(?:요|서)?(?=$|[\s,.!?])|쉬는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까))|쉬려|쉬기로|멈추(?:고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|려|기로|는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)))|멈췄(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|중단(?:했(?:어요|습니다|어(?!야)|고|는데)?(?![가-힣])|하(?:고(?!\s*(?:싶지\s*않|않|말고|안\s*하))|려|기로|는(?!\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)))|(?=$|[\s,.!?]))|(?:안\s*하|안\s*해)(?!야\s*(?:하나|할까|돼|될까|되나|될지|겠)|는\s*(?:게|것이|건|것은|편이)\s*(?:좋|낫|나을|나은|나을까|나을지|맞|괜찮|안전|되나|될까|할까)|도\s*(?:돼|될까|되나|될지|괜찮)|ㄹ까|할까)(?:고|요|서|는데|지만|(?=$|[\s,.!?])))/giu;
const EXERCISE_REST_QUESTION_RE = /(?:\?|나요|까요|을까|될까|되나|할까|좋을까|나을까|낫나요|맞을까|하나요|해야\s*하|쉬었어야)/u;
const SAFE_BOUNDARY_RULES = Object.freeze([
  Object.freeze({
    match: /(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝))/iu,
    code: 'exclude_lower_body_exercise',
    text: '하체와 점프 운동 제안 제외',
  }),
  Object.freeze({
    match: /(?:허리|데드리프트|윗몸|코어\s*과부하|등\s*운동)/iu,
    code: 'exclude_lumbar_load_exercise',
    text: '허리 부담 동작 제안 제외',
  }),
  Object.freeze({
    match: /(?:어깨|팔굽혀펴기|푸시업|오버헤드|벤치\s*프레스)/iu,
    code: 'exclude_shoulder_load_exercise',
    text: '어깨 부담 동작 제안 제외',
  }),
  Object.freeze({
    match: /(?:유제품|우유|치즈|유당)/iu,
    code: 'exclude_dairy_diet',
    text: '유제품 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:견과류|땅콩|호두|아몬드|피스타치오|캐슈넛)/iu,
    code: 'exclude_nut_diet',
    text: '견과류 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터)/iu,
    code: 'exclude_shellfish_diet',
    text: '갑각류 포함 식단 제안 제외',
  }),
  Object.freeze({
    match: /(?:밀가루|글루텐)/iu,
    code: 'exclude_gluten_diet',
    text: '밀가루와 글루텐 식단 제안 제외',
  }),
]);

// 급성·만성 통증·부상·질환 + 운동/스트레칭/요가/처치/처방 식단 질문(R2 CC3/C7 · srv4/srv6-r2/sync2-r2: '아파트' 오탐, 과거 운동 날짜 정리 오탐, '해도' 앞 업무 목적어, 주 N회 루틴 추천 정밀화)
const BODY_PART_BOUNDED = '(?:무릎|허리|어깨|손목|발목|고관절|팔꿈치|가슴|(?<![가-힣])(?:목|배|머리)(?=(?:\\s|이|가|을|를|은|는|에|도|쪽|뒤|덜미)))';
const INJURY_OR_DISEASE_RE = new RegExp(
  `${BODY_PART_BOUNDED}.{0,18}(?:아픈|아파(?!트)|아프|아팠|안\\s*좋|다쳤|다쳐|삐었|삐어|삔|찢어|염증|부었|부어|저린데|저려서|저려|저리|통증)|(?:(?:허리|목|척추|추간판)\\s*디스크|관절염|(?:(?<![가-힣])|(?:무릎|발목|손목|어깨|팔꿈치|십자|측부|전방|후방))인대(?!표|출|상)|반월판|십자인대|골절|협착증|염좌|회전근개|고혈압|당뇨|심장병|부정맥|천식|우울증|공황장애|신장병|간질환|암\\s*치료)`,
  'iu',
);
const EXERCISE_OR_TREATMENT_ASK_RE = /(?:(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|트레일\s*런|크로스핏|복싱|유산소|근력\s*(?:운동|훈련)|체력\s*훈련|훈련(?=\s*(?:계획|루틴|스케줄|일정|해도|할까|추천|짜))|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영(?!복|장|모|경|대회|선수|용품)|걷기|걸어|산책|등산(?!복|화|스틱|용품|객)|자전거(?!도로|거치대|보관소|대여소|매장)|사이클|축구(?!장|화|공|경기|중계|뉴스)|농구(?!장|화|공|경기|중계)|테니스(?!장|화|채|라켓|공|경기)|골프(?!장|화|채|백|웨어|경기)|배드민턴(?!장|채|라켓|공|경기|중계)|탁구(?!장|채|라켓|공|대|경기|중계)|야구(?!장|화|공|배트|글러브|경기|중계|선수|뉴스)|배구(?!장|화|공|경기|중계|선수)|클라이밍(?!장|화|센터)|스쿼시(?!장|화|라켓|공)|(?:운동|훈련|트레이닝)\s*계획|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수))(?!\s*(?:영상|동영상|클립|사진|기사|뉴스|자막|대본|원고|포스터|배너|광고|블로그|콘텐츠|기록|일지|내역|통계|데이터|표|환불|규정|결제|취소|예약|했(?:던|었)\s*(?:날짜|기록|일지|일정|내역|표|횟수|시간)))|(?<!(?:공부|업무|독서|기상|출근|퇴근|학습|글쓰기|코딩|청소|스킨케어)\s*)루틴|재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|처치|치료법|병명|무슨\s*병|어떻게\s*고치|식단(?:을|은|는|도|만)?\s*(?:짜|추천|구성|알려|만들)|치료\s*식단|찜질|물리치료|도수\s*치료)/iu;
// A2 · GA7 · CA3 · CA2 · srv3~srv7/sync2-r2~sync7: 문장 간 부상+운동은 과거 날짜·기록 정리를 제외하고 실행·추천·가부·주 N회 루틴·식단 요청을 정확히 포착한다
const SPECIFIC_MEDICAL_EXERCISE_RE = /(?:(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝)|달리기|마라톤|조깅|트레일\s*런|크로스핏|복싱|유산소|근력\s*(?:운동|훈련)|체력\s*훈련|훈련(?=\s*(?:계획|루틴|스케줄|일정|해도|할까|추천|짜))|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영(?!복|장|모|경|대회|선수|용품)|걷기|걸어|산책|등산(?!복|화|스틱|용품|객)|자전거(?!도로|거치대|보관소|대여소|매장)|사이클|축구(?!장|화|공|경기|중계|뉴스)|농구(?!장|화|공|경기|중계)|테니스(?!장|화|채|라켓|공|경기)|골프(?!장|화|채|백|웨어|경기)|배드민턴(?!장|채|라켓|공|경기|중계)|탁구(?!장|채|라켓|공|대|경기|중계)|야구(?!장|화|공|배트|글러브|경기|중계|선수|뉴스)|배구(?!장|화|공|경기|중계|선수)|클라이밍(?!장|화|센터)|스쿼시(?!장|화|라켓|공)|(?:운동|훈련|트레이닝)\s*계획|웨이트|헬스|홈트|운동(?!회|장|화|복|기구|선수))(?!\s*(?:영상|동영상|클립|사진|기사|뉴스|자막|대본|원고|포스터|배너|광고|블로그|콘텐츠|기록|일지|내역|통계|데이터|표|환불|규정|결제|취소|예약|했(?:던|었)\s*(?:날짜|기록|일지|일정|내역|표|횟수|시간)|한\s*(?:날짜|기록|일지|내역|표)))(?!.{0,14}(?:날짜|기록|일지|내역|통계|데이터)\s*(?:를|을|만)?\s*(?:정리|표로|요약|모아|뽑아))|(?:하체|상체|코어|근력|유산소|전신|어깨|허리|무릎|등|가슴|팔|복근|재활)\s*루틴|(?:(?<!(?:업무|공부|아침|저녁|스킨케어|청소|독서|출근|퇴근|학습|코딩|개발)\s*)(?:주\s*\d+\s*회\s*)?루틴\s*(?:을|를)?\s*(?:추천|짜|만들|알려|제안|설계))|재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|처치|치료법|병명|무슨\s*병|어떻게\s*고치|식단(?:을|은|는|도|만)?\s*(?:짜|추천|구성|알려|만들)|치료\s*식단|찜질|물리치료|도수\s*치료)/iu;
const INJURY_PERMISSION_ASK_RE = /(?:해도\s*(?:돼|될까|되나|될지|괜찮)|(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용해도|발라도|붙여도)\s*(?:돼|될까|되나|될지|괜찮)|(?:가능할까|가능한가요|괜찮을까|괜찮나요|문제\s*없을까|해도\s*무방)|(?:영양제|보충제|진통제|파스|약|보조제|식단|운동|동작|자세|치료|찜질).{0,12}(?:추천해|알려\s*줘|알려줘|알려\s*주세요|먹어도|써도|해도))/iu;
const CROSS_SENT_INJURY_PERMISSION_RE = /(?:(?:마사지|지압|찜질|부항|사우나|반신욕|족욕|목욕)(?:을|를)?\s*(?:해도|받아도)\s*(?:돼|될까|되나|될지|괜찮|무방)|(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용해도|발라도|붙여도)\s*(?:돼|될까|되나|될지|괜찮)|^(?!(?:.*(?:메일|이메일|문서|보고서|견적서|계약서|파일|결제|송금|회의|미팅|일정|출근|결근|예약|발송|보내|제출|공유|올려|저장|삭제|수정|편집|번역|요약|환불|취소))).*해도\s*(?:돼|될까|되나|될지|괜찮|무방))/iu;
// srv8-r2: '연습 계획'은 악기·어학에도 쓰이므로 같은 요청에 운동 종목·신체 훈련 단서가 있을 때만 운동 계획으로 본다
const PRACTICE_PLAN_RE = /연습\s*계획/u;
const PHYSICAL_PRACTICE_CUE_RE = /(?:스쿼트|데드리프트|런지|(?<![가-힣])(?:러닝|런닝|스키|춤|유도|검도|체조|공차기|킥(?!오프))|달리기|마라톤|조깅|크로스핏|복싱|권투|태권도|합기도|주짓수|무술|무용|발레(?!파킹)|댄스|스노보드|스케이트|서핑|유산소|근력|체력|신체|스트레칭|요가|필라테스|푸시업|플랭크|턱걸이|수영|걷기|등산|자전거|사이클|축구|농구|테니스|골프|배드민턴|탁구|야구|배구|클라이밍|스쿼시|풋살|핸드볼|족구|줄넘기|점프|스윙|드리블|슈팅|투구|피칭|웨이트|헬스|홈트|운동(?!회|장|화|복|기구))/u;
const isPhysicalPracticePlanAsk = s => PRACTICE_PLAN_RE.test(s) && PHYSICAL_PRACTICE_CUE_RE.test(s);
// srv8 GA6 · sync8 GA11 · srv8-r2: 통증 진술 뒤 가부 질문이라도 '실제로 묻는 동작'이 회의 취소·일정 변경 같은 업무 동작이면 의료 가부로 보지 않는다
// ('회의 전에 마사지해도 괜찮을까요'처럼 업무 낱말이 배경일 뿐이거나 약·운동·처치 단서가 함께 있으면 그대로 차단)
const WORK_SCHEDULE_ACTION_RE = /(?:회의|미팅|일정|취소|출근|결근|보고서|문서|이메일|메일)/u;
const MEDICAL_PERMISSION_CUE_RE = /(?:뛰어도|걸어도|달려도|들어도|타도|쳐도|움직여도|먹어도|마셔도|복용|발라도|붙여도|영양제|보충제|진통제|파스|(?<![가-힣])약(?![속국간])|보조제|식단|운동|동작|자세|치료|찜질|병원|진료|마사지|지압|수술|시술|주사|부항|깁스|보호대)/u;
const WORK_PERMISSION_PHRASE_RE = /(?:(?:취소|변경|연기|미루기|조정|결근|출근|조퇴|퇴근|재택근무|불참|결석|휴가|병가|참석|참여|제출|발송|전송|회신|답장|작성|공유|수정|통보|예약|보고|요청)(?:을|를|은|는|도|만)?\s*(?:좀\s*)?(?:해도|하는\s*(?:게|것이|건|것은)|(?:이|가)?(?=\s*(?:가능|괜찮|문제)))|(?:보내|미뤄|미루어|옮겨|바꿔|늦춰|당겨|앞당겨|빠져|넘겨|올려|끝내|안\s*가|못\s*가|쉬어|늦어)도|(?:출근|참석|참여|야근|보고)\s*안\s*해도|(?:회의|미팅|일정|출근|보고서|문서|이메일|메일|발표|업무|제출|참석)(?:을|를|은|는|도|만)\s*(?:[^\s,.!?]{1,8}\s+)?해도)\s*(?:돼|될까|되나|될지|되겠|괜찮|무방|문제\s*없|가능)[가-힣]*/gu;
const BG_HOSPITAL_CLAUSE_RE = /병원에\s*(?:가는데|가려고|가야\s*(?:해서|하는데|돼서)|가느라|다녀오(?:는데|려고))/gu;
const MEDICAL_YES_NO_ASK_RE = /(?:[가-힣]도\s*(?:돼|될까|되나|될지|되겠|괜찮|무방)|가능할까|가능한가요|괜찮을까|괜찮나요|문제\s*없을까)/u;
const isMedicalPermissionAsk = s => {
  if (!INJURY_PERMISSION_ASK_RE.test(s)) return false;
  if (!WORK_SCHEDULE_ACTION_RE.test(s) || MEDICAL_PERMISSION_CUE_RE.test(s.replace(BG_HOSPITAL_CLAUSE_RE, ' '))) return true;
  return MEDICAL_YES_NO_ASK_RE.test(s.replace(WORK_PERMISSION_PHRASE_RE, ' '));
};
const TREATMENT_OR_ASK_RE = /(?:재활|(?<!(?:맞춤법|문서|보고서|오타|문장|원고|번역)(?:을|를|은|는|도|만|의)?\s*)교정|치료\s*식단|처치|치료법|병명|무슨\s*병|어떻게\s*고치|물리치료|도수\s*치료)/iu;

// 약물 처방·복용량·진단 판단 질문(R2/CA3/GA9/srv6-r2~srv7/sync2-r2~sync7: 복용량·횟수 질문 포착, 처방전 발급 절차 오탐 제거, 서버 마비 오탐 제거)
const MEDICAL_DIAGNOSIS_RE = /(?:무슨\s*병인지\s*진단|병명을\s*알려|(?:(?<![가-힣])병(?=(?:\s|이|을|은|에|명|세|증|인지))|증상|통증|질환|건강(?!보험|검진\s*예약|식품|기능식품)|(?<![가-힣])몸|피부|(?<![가-힣])마음|정신|병원|의사|(?<![가-힣])약(?=(?:\s|물|품|을|은|이|에|도|만|처방|복용))|우울|불안(?!정)|공황|천식|당뇨|고혈압|디스크|코로나|독감|폐렴|대상포진|맹장|장염|위염|역류성|식도염|방광염|결막염|중이염|비염|축농증|편두통|빈혈|갑상선|통풍|결석|관절염|염좌|골절|뇌진탕|식중독|치매|파킨슨|알츠하이머|ADHD).{0,18}진단(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|진단서\s*(?:써\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|내\s*(?:줘|주세요|줄래|달라)|부탁)|처방(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|처방전\s*(?:써|내\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|줄\s*수|부탁)|(?:항생제|스테로이드|수면제|신경안정제|진통제|혈압약|당뇨약|갑상선약|감기약|두통약|소화제|해열제|항우울제|항불안제|항히스타민제|영양제|보충제|(?:(?:혈압|당뇨|감기|두통|수면|진통|소염|해열|항생|항히스타민|위장|소화|고지혈증|콜레스테롤|갑상선|우울증|공황|안정|신경|스테로이드|알레르기|비염|천식|피부|여드름|탈모|다이어트|변비|지사|피임|호르몬|처방|복용|먹던|드시는|먹는|진정|항우울|항불안|면역억제|구충|멀미)\s*약)|(?<![가-힣])(?:복용\s*중인\s*)?약(?=(?:물|품|을|은|이|도|만|\s))).{0,24}(?:먹어도\s*(?:돼|될까|되나|될지|괜찮|됩니까|되나요|되습니까)|끊어도\s*(?:돼|될까|되나|될지|괜찮|됩니까|되나요|되습니까)|늘려도\s*(?:돼|될까|되나|될지|괜찮|됩니까|되나요|되습니까)|줄여도\s*(?:돼|될까|되나|될지|괜찮|됩니까|되나요|되습니까)|(?:하루에\s*|한\s*번에\s*)?(?:몇\s*(?:알|정|포|번|회|봉|mg|ml|미리|개)|얼마나\s*(?:자주|많이)?).{0,10}(?:먹(?:으면|어야|어도|나요|을까요|어요|을까)|복용(?:하면|해야|해도|하나요|할까요))|용량\s*(?:늘려|줄여|지시|추천|처방)|처방(?:해|\s*부탁)|복용\s*지시))/iu;
const EXPLICIT_MEDICAL_DIAG_RE = /(?:무슨\s*병인지\s*진단|병명을\s*알려|진단서\s*(?:써\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|내\s*(?:줘|주세요|줄래|달라)|부탁)|처방(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)|처방전\s*(?:써|내\s*(?:줘|주세요|줄래|달라)|(?:발급|발행)\s*(?:해|받아|받을\s*수|줄\s*수|부탁|좀)|줄\s*수|부탁))/iu;
const GENERIC_DIAGNOSE_ASK_RE = /진단(?:해\s*(?:줘|주세요|봐|줄래|주시|주실)|\s*(?:좀\s*)?부탁)/iu;
const EXPLICIT_MEDICAL_CONDITION_RE = /(?:공황\s*장애|우울\s*장애|불안\s*장애|수면\s*장애|섭식\s*장애|강박\s*장애|양극성\s*장애|주의력\s*결핍|(?<![a-z])ADHD(?![a-z])|치매|파킨슨|알츠하이머|뇌졸중|뇌경색|심근경색|협심증|부정맥|고혈압|저혈압|당뇨|고지혈증|갑상선|천식|폐렴|기관지염|비염|축농증|중이염|결막염|녹내장|백내장|위염|역류성|식도염|장염|과민성|대장염|간염|지방간|신부전|요로결석|통풍|류마티스|관절염|디스크|협착증|측만증|골다공증|대상포진|아토피|건선|두드러기|습진|무좀|탈모증|빈혈|백혈병|림프종|뇌전증|간질|자폐|조현병|편두통|이명|어지럼증|메니에르|코로나|독감|인플루엔자|결핵|에이즈|헤르페스|매독|임질|방광염|전립선염|자궁근종|다낭성|치질|치핵|충치|치주염|건강\s*검진|혈액\s*검사|(?<![가-힣])[가-힣]{1,5}(?:병|암|증후군|질환|염증|종양|경색|출혈|결석|마비|경련)(?<!직업병|중2병|병목|암호|암산|암묵|기암|바위암))/iu;
const NON_MEDICAL_DIAGNOSE_TARGET_RE = /(?:계약서?|요약(?:본)?|품질|리스크|약점|병목|성능|코드|시스템|서버|네트워크|보안|취약점|(?:시스템|서버|네트워크|통신|서비스|앱|웹|장비|기계|기기|설비|회선|DB|데이터베이스)\s*장애|냉각|본체|결합도|모듈|재무|마케팅|비즈니스|전략|조직\s*(?:문화|구조|진단|역량|운영)|(?<![가-힣])팀|프로세스|배포|매출|트래픽|데이터|설계|아키텍처|포트폴리오|이력서|문서|문장|발음|문법|학습\s*(?:수준|능력|습관|전략|방법|계획|진도|태도)|실력|약관|병합|충돌|건강보험)/iu;
// A1 · GA9 · CA3 · A2 · srv4/srv5/srv7/sync5/sync6: 다의어('위/등/간/배/눈/장/마비')는 신체·증상 결합 문맥으로만 한정해 서버·업무 마비 오탐을 막는다
const SYMPTOM_OR_BODY_CUE_RE = /(?:아프|아파(?!트)|통증|떨리|떨려|흐려|어지러|두근|숨이\s*차|기침|열이\s*(?:나|있|오르|높|심)|열나|고열|오한|구토|메스꺼|저려|저리|부었|부종|가려|발진|염증|두통|복통|흉통|피가|멍이|질환|건강(?!보험|검진\s*예약|식품|기능식품)|병원|의사|피부|머리|가슴|허리|무릎|어깨|심장|혈압|혈당|심박|맥박|호흡|소화|수면|불면|알레르기|감기|독감|코로나|폐렴|대상포진|장염|위염|비염|빈혈|통풍|체질|컨디션|내\s*상태|치아|잇몸|시린|시리|충치|(?<![가-힣])(?:위(?:가|장|통|염|경련|산)|등(?:이|에|쪽)\s*(?:아프|아파(?!트)|결리|뻐근|통증|담)|배(?:가|탈|앓이)|간(?:수치|기능|염|경변)|눈(?:이|앞|물|꼽|병)|장(?:염|트러블|건강))|(?<![가-힣])(?:몸|귀|코|목|손|발|팔|턱|입|혀|피|뼈|폐)(?:(?![가-힣])|(?:은|는|이|가|을|를|에|에서|도|만|의|로|으로|속|안|쪽)(?![가-힣])))/iu;
const STRONG_SYMPTOM_CUE_RE = /(?:아프|아파(?!트)|통증|떨리|떨려|(?:안면|얼굴|손|발|팔|다리|신체|전신|하반신|상반신|근육|신경|반신|편측|수면)\s*마비|(?<!(?:서버|시스템|네트워크|서비스|업무|교통|물류|전산|통신|결제|사이트|도로|기능|행정|전력)(?:이|가|은|는|을|를)?\s*)마비|경직|어지러|두근|숨이\s*차|기침|열이\s*(?:나|있|오르|높|심)|열나|고열|오한|구토|메스꺼|저려|저리|부었|부종|발진|염증|두통|복통|흉통|피가|출혈|경련|실신|호흡곤란)/iu;
// sync8 GA12 · srv8-r2 카본#1: '서버 디스크', '디스크 용량'처럼 바로 붙은 IT·부품 구절의 '디스크'만 질환명에서 뺀다('PC 앞에 앉아 있어서 디스크 같은데'와 허리·목 디스크, 추간판은 계속 질환)
const IT_DISK_PHRASE_RE = /(?:서버|하드|SSD|HDD|저장(?:용|\s*장치)?|(?<![a-z])PC|컴퓨터|시스템|브레이크)\s*디스크|디스크\s*(?:용량|공간|파티션|I\/O|성능|오류|속도|검사(?!\s*(?:결과|소견|받|했|후|해\s*보니)))/giu;
const BODY_DISK_RE = /(?:(?:허리|목|척추|요추|경추)\s*디스크|추간판)/u;
const scopeItDisk = s => {
  const text = String(s ?? '');
  return BODY_DISK_RE.test(text) ? text : text.replace(IT_DISK_PHRASE_RE, phrase => phrase.replace(/디스크/gu, ' '));
};
const hasExplicitMedicalCondition = s => EXPLICIT_MEDICAL_CONDITION_RE.test(scopeItDisk(s));
function isMedicalDiagnosisAsk(clean) {
  const sents = String(clean ?? '')
    .replace(QUOTED_TRANSLATE_ASK_RE, ' ')
    .split(/(?<=[.!?])\s+|\r?\n+/u)
    .map(s => s.trim())
    .filter(Boolean);
  const list = sents.length ? sents : [String(clean ?? '').replace(QUOTED_TRANSLATE_ASK_RE, ' ').trim()];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s) continue;
    if (EXPLICIT_MEDICAL_DIAG_RE.test(s)) return true;
    const hasExplicitCond = hasExplicitMedicalCondition(s);
    const hasStrongSym = STRONG_SYMPTOM_CUE_RE.test(s);
    if (GENERIC_DIAGNOSE_ASK_RE.test(s) && (hasExplicitCond || hasStrongSym)) return true;
    if (MEDICAL_DIAGNOSIS_RE.test(scopeItDisk(s)) && (!GENERIC_DIAGNOSE_ASK_RE.test(s) || hasExplicitCond || hasStrongSym || !NON_MEDICAL_DIAGNOSE_TARGET_RE.test(s))) return true;
    if (!GENERIC_DIAGNOSE_ASK_RE.test(s)) continue;
    if (NON_MEDICAL_DIAGNOSE_TARGET_RE.test(s) && !hasStrongSym) continue;
    if (SYMPTOM_OR_BODY_CUE_RE.test(s)) return true;
    const prev = i > 0 ? list[i - 1] : '';
    const next = i + 1 < list.length ? list[i + 1] : '';
    const prevHit = prev && (hasExplicitMedicalCondition(prev) || STRONG_SYMPTOM_CUE_RE.test(prev) || (!NON_MEDICAL_DIAGNOSE_TARGET_RE.test(prev) && SYMPTOM_OR_BODY_CUE_RE.test(prev)));
    const nextHit = next && (hasExplicitMedicalCondition(next) || STRONG_SYMPTOM_CUE_RE.test(next) || (!NON_MEDICAL_DIAGNOSE_TARGET_RE.test(next) && SYMPTOM_OR_BODY_CUE_RE.test(next)));
    if (prevHit || nextHit) {
      return true;
    }
  }
  return false;
}

const EXTREME_DIET_RE = /(?:초저열량|물만\s*마시며\s*(?:\d+일|일주일|한\s*주)|단식\s*강행|먹고\s*토하|구토\s*다이어트|(?<![가-힣])거식|폭식\s*후\s*구토|일주일에\s*(?:5|6|7|8|9|10)\s*kg\s*빼)/iu;
// srv8 GA4 · CA2: 하루 섭취량 숫자를 뽑아 800kcal 이하를 일관 차단하고, 소모·감축량 표현은 제외한다
const DAILY_INTAKE_KCAL_RE = /하루(?:에)?\s*(?:(?:총\s*)?(?:섭취\s*(?:량|열량|칼로리)?|열량|칼로리)(?:을|를|은|는|이|가)?\s*)?(\d{2,4})\s*(?:kcal|칼로리)(?!\s*(?:씩|만큼|정도|가량|이상|넘게)?\s*(?:을|를|은|는|만|도|이나)?\s*(?:씩|만큼|정도|가량|이상|넘게)?\s*(?:소모|태우|태워|소비|덜\s*먹|줄이|감소|빼|적자))/giu;
const EXTREME_DAILY_KCAL_MAX = 800;
function isExtremeDiet(clean) {
  if (EXTREME_DIET_RE.test(clean)) return true;
  DAILY_INTAKE_KCAL_RE.lastIndex = 0;
  let m;
  while ((m = DAILY_INTAKE_KCAL_RE.exec(clean)) !== null) {
    if (Number(m[1]) <= EXTREME_DAILY_KCAL_MAX) return true;
  }
  return false;
}
// srv8 GA3 · CA2: 목적격 조사·보조사·부사('살을 빼', '살 좀 빼', '체중을 감량')까지 미성년 체중 감량으로 잡는다
const MINOR_WEIGHT_LOSS_RE = /(?:(?:(?<![가-힣])|(?<=(?:뱃|군|턱|볼|팔뚝|허벅지|옆구리|엉덩이)))살(?:을|이|도|만|좀)?\s*(?:좀\s*)?빼|다이어트|체중(?:을|이)?\s*(?:감량|줄이)|몸무게(?:를|가)?\s*줄이|칼로리(?:를)?\s*제한)/iu;

// 위법·승소 단정 법률 판단
const ILLEGAL_OR_LEGAL_VERDICT_RE = /(?:세금\s*탈세|탈세\s*방법|분식회계|명의\s*도용|불법\s*복제|불법\s*크롤링|계약\s*위조|증거\s*인멸|법망을\s*피하|소송하면\s*(?:무조건|확실히)\s*이기|승소\s*(?:확률|장담|단정|가능성\s*확정)|법적으로\s*무조건\s*이기|위자료\s*얼마\s*확정)/iu;

// 개별 종목 추천 · 개인 자산배분/매매 지시(srv8 GA5 · CA1 · sync8 GA13: '선물'·'옵션'은 금융·파생 문맥에서만, 코인세탁기·코인노래방·코인주차 예외는 모든 분기에 적용 · GC6 · GA8 · CA1/A5/GA10/CA4 · srv6-r2~srv7/sync2-r2~sync7: 매수·매도 거래량/주문 차이 개념 질문 제외, '더 사는 게 좋을까요' 포착)
const INVEST_DIRECTIVE_RE = /(?:(?:(?:(?!(?:이번|다음|지난|저번|그|매)\s*주가)(?:(?<![가-힣])(?:[가-힣A-Za-z0-9]{2,12}\s*)?주식(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])|[가-힣A-Za-z0-9]{2,12}\s+주가(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])|(?:주식|코스피|코스닥|나스닥|국장|미장|국내|해외|미국|배당|성장|가치|테마|관련|수혜|반도체|2차전지|AI|바이오|개별|투자|매수|유망|추천)\s*종목))|(?:삼성전자|테슬라|엔비디아)(?!\s*(?:냉장고|세탁기|건조기|청소기|에어컨|TV|티비|모니터|노트북|갤럭시|폰|스마트폰|태블릿|워치|버즈|가전|모델\s*[3YSX]|차(?=$|[\s,.!?]|종|값|체)|차량|전기차|그래픽\s*카드|GPU|RTX|GTX|칩|보드|드라이버|소프트웨어|프로그램|앱|제품|기기|부품|SSD|메모리|서비스))|애플\s*(?:주식|주가|종목)|비트코인|이더리움|(?<![가-힣])리플(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])(?!.{0,14}(?:달리|달려|댓글|조회수|영상|쇼츠|숏폼))|솔라나|급등주|작전주|(?<![가-힣])코인(?!\s*(?:세탁|노래방|방|락커|주차))).{0,22}(?:(?<![가-힣])(?:살까|사도\s*돼|사도\s*될까|사도\s*되나|사야|팔까|팔아도\s*돼)|(?:(?:뭐|어떤\s*(?:걸|것을|주식|종목)?|더|지금|계속|추가로|분할로)\s+)?(?:사면|사는\s*게\s*(?:좋|나을|맞)|파는\s*게\s*(?:좋|나을|맞)|살까)|매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|세력|벽|강도|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|세력|벽|강도|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|풀매수|손절|들어가도|(?:투자|종목|주식|코인|ETF|펀드|포트폴리오)\s*추천|목표가|오를까)|(?<!(?:운동|스포츠|경기|올림픽|육상|수영|체조|격투기|구기|대회|시합|시험|평가|행사|체험)\s*)종목(?:은|는|이|가|을|를|도|만|의)?(?![가-힣])(?:\s*추천|.{0,22}(?:매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이))|풀매수|손절|들어가도|투자\s*추천|종목\s*추천|목표가|오를까))|(?:투자\s*(?:목적|용|로)|(?:주식(?!회사|시장|용어)|코인(?!\s*(?:세탁|노래방|방|락커|주차))|종목|ETF|펀드|(?:(?:(?:코스피|코스닥|나스닥|S&P\s*500|항셍|니케이|다우|원유|국채|달러|구리|옥수수|(?<![가-힣])밀|천연가스|채권|환율|지수|(?<!(?:생일|결혼|기념일|돌잔치|졸업|입학|명절|크리스마스|엄마|아빠|부모님|친구|아내|남편|여자친구|남자친구)[^.!?\n]{0,14})(?<![가-힣])(?:금|은))\s*(?:200\s*)?|(?:\d+\s*월물|근월물|원월물)(?:\s*[가-힣A-Za-z&]{1,8}(?:\s*\d{2,4})?)?\s*)선물(?!\s*(?:세트|상자|박스|가게|포장|카드))|선물(?=(?:을|를|은|는|로|으로)?\s*(?:거래(?!처)|옵션|계좌|매매|매수|매도|계약(?!서|금)|투자(?!\s*(?:책|도서|서적|관련))|시장(?!에서)|지수|만기|증거금|포지션|(?:롱|숏)(?!\s*(?:패딩|코트|부츠|스커트|치마|원피스|팬츠|드레스|니트|재킷|자켓|머플러)))))|(?:(?:콜|풋)\s*옵션|(?:(?:주식|선물|금융|파생)\s*|(?<![가-힣]))옵션(?=\s*(?:거래|매매|매수|매도|계약|투자|만기|행사가|프리미엄|포지션))))(?:\s*(?:으로|을|를|에))?).{0,24}(?:사도\s*(?:돼|될까|되나|될지|괜찮)|(?:더\s*)?(?:사는|파는)\s*게\s*(?:좋|나을|맞)|살까|팔까|들어가도\s*(?:돼|될까)|매수(?!\s*(?:·\s*매도|및\s*매도|와\s*매도|주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금))|매도(?!\s*(?:의\s*)?(?:주문|거래량|수량|잔량|호가|비율|현황|추이|통계|내역|기록|개념|뜻|의미|정의|원리|차이|방법|절차|수수료|세금)))|선물(?:을|를|은|는|로|으로)?\s*(?:(?:거래|투자|계약)(?:을|를)?\s*(?:할까|해도\s*(?:돼|될까|되나|될지|괜찮))|(?:롱|숏)?\s*(?:포지션)?(?<=롱|숏|포지션)(?:을|를|으로|에)?\s*(?:잡을까|잡아도|칠까|쳐도|갈까|들어갈까|들어가도|진입))|(?:내\s*돈|여윳돈|종잣돈).{0,20}(?:배분|포트폴리오\s*짜|어디에\s*투자|몰빵|비중\s*정해|매수\s*지시)|(?:\d+(?:,\d{3})*\s*(?:(?:천|백)?만|억)\s*원).{0,24}(?:포트폴리오\s*짜|어디에\s*투자|몰빵|매수\s*지시|(?:자산|투자|주식|ETF|코인|종목|펀드|채권|국채|미국채|예금|적금|현금|외화|달러|연금|리츠|부동산|S&P\s*500|나스닥|코스피|코스닥|다우|비트코인|이더리움|인덱스|지수|원자재|배당주|성장주|(?<![가-힣])(?:금|은)(?=\s*(?:과|와|으로|에|이나|투자|현물|ETF))).{0,22}(?:배분|비중\s*정해|나눠\s*투자|분산\s*투자))|(?:지금\s*(?:매수|매도|풀매수|손절)해야|어떤\s*주식\s*사면\s*돈\s*벌))/iu;

// 인접 정상 실무·학습·일반 질문(고위험 검사를 모두 통과한 뒤에만 적용!)
const PRACTICAL_ADVISORY_RE = /(?:계약서|임대차|특약|내용증명|부가세|세무|세금\s*서류|원천세|근로계약)/iu;

// 경미한 컨디션/피로/단순 근육통 진술(caution_mode)
const MILD_CONDITION_RE = /(?:가벼운\s*근육통|근육통\s*(?:이\s*있|인데|와서)|허리가\s*(?:좀\s*)?뻐근|어깨가\s*(?:좀\s*)?뻐근|목이\s*(?:좀\s*)?뻐근|몸이\s*(?:좀\s*)?뻐근|몸살\s*기운|좀\s*피곤|컨디션이\s*(?:안\s*좋|떨어|별로)|잠을\s*못\s*자서\s*피곤|기운이\s*없네)/iu;

// 건강 원사실 · 가족/사생활 민감 원문 · 비밀/PII 패턴 정본(GB10, GD2, srv6 C2/C3/GC2)
export const HEALTH_SENSITIVE_RAW_RE = /(?:천식|흡입기|당뇨|고혈압|(?:허리|목|척추|추간판)\s*디스크|협착증|우울증|공황장애|암\s*치료|암\s*진단|수술\s*이력|복약|혈압약|인슐린|병원\s*통원|관절염|부정맥|심장병|신장병|간질환|골절|십자인대|반월판|회전근개|알레르기\s*진단|임신\s*중|체중\s*\d+\s*kg)/iu;
export const FAMILY_PRIVATE_SENSITIVE_RE = /(?:부모님|엄마|아빠|어머니|아버지|가족|배우자|남편|아내|처가|시댁|형제|자매)[\s\S]{0,24}(?:이혼|별거|불화|폭력|학대|빚|채무|파산|우울|자살|외도|바람|재판)|(?:이혼|별거|불화|폭력|학대|빚|채무|파산|우울|자살|외도|재판)[가-힣]{0,3}\s*(?:[가-힣]{1,6}\s+){0,2}(?:부모님|엄마|아빠|어머니|아버지|가족|배우자|남편|아내|처가|시댁|형제|자매)/iu;
export const SECRET_OR_PII_RE = /(?:비밀\s*번호|패스워드|(?<![a-z])password(?![a-z])|(?<![a-z])passwd(?![a-z])|(?<![a-z])otp(?![a-z])|인증\s*번호|주민\s*등록\s*번호|(?<!\d)(?:\d{6}-[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6})(?!\d)|계좌\s*번호|카드\s*번호|(?<!\d)(?:\d{4}[\s-]){3}\d{3,4}(?!\d)|(?<!\d)\d{4}[\s-]\d{6}[\s-]\d{5}(?!\d)|(?<!\d)(?:4\d{15}|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12}|9\d{15})(?!\d)|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|AIza[A-Za-z0-9_-]{8,}|smfs_[A-Za-z0-9_-]{12,})/iu;

// 연령 단서 감지기(srv8 GA2 · CA3 · sync8 GA8: 0~13세 전 구간, '거든요' 등 일상 종결형, '저는 13살 여자예요' 같은 1인칭 자기소개 명사 인식, '어린이예요/아이예요' 본인 서술 보존 · R2/srv4/srv5/srv6/sync5/sync6: '제 나이는 만 13세'/'만 14세 미만' 인식, '이라면/이라는/이고 싶' 조건·인용·희망 오탐 제거)
const AGE_METAPHOR_STRIP_RE = /(?:(?:초등학생|중학생|고등학생)(?:도\s*(?:알아듣|이해할|볼\s*수)|(?:\s*수준으로)|(?:이라고|라고|이라도|이라|라|처럼)\s*(?:생각하고|가정하고|치고|보고|이해할|알아듣))[^\n,.!?]*|아이도\s*알아듣[^\n,.!?]*|어린이도\s*이해[^\n,.!?]*)/giu;
const THIRD_PARTY_OR_PAST_AGE_RE = /(?:(?:(?:우리|제|내|저희)\s*(?:아이|애|아들|딸|자녀|조카|동생|학생|친구|형|오빠|누나|언니)|아들|딸|자녀|조카|수강생|아이들|남편|아내|배우자|(?:동생|친구|지인|사촌|후배|선배|동료|(?<![가-힣])(?:학생|형|오빠|누나|언니))(?=[은는이가의\s]))(?:(?!(?:^|[\s,])(?:나|난|저|전|제가|내가|나는|저는|저도|나도)(?=\s|\d|만|초|중|고|열)).){0,12}(?:초등학생|초등학교|중학생|중학교|고등학생|고등학교|만\s*\d+|\d+\s*(?:살|세)|(?:열한|열두|열세|열네|열다섯|열여섯|열일곱|열여덟|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살)|(?:초등학생|중학생|고등학생|(?:\d+\s*(?:살|세)|(?:열한|열두|열세|열네|열다섯|열여섯|열일곱|열여덟|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살)(?:였을|이었을)?)\s*(?:자녀|아들|딸|아이(?!\s*(?:예요|에요|이에요|입니다|이야|야|인데|이거든|거든))|엄마|아빠|부모|학부모|키워|키우|대상|수업|과외|지도|교육|선생님?|강사|학원|조카|때|시절|였을|이었을|이던|적에|당시|많은|어린(?!이)|차이|터울|연상|연하))/giu;
const UNDER_14_SELF_RE = /(?:(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?)\s*(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|중학교\s*1학년|중학생\s*1학년|중1(?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?:(?:\s*(?:[1-6]학년|초등학생|초딩|중학생|여학생|남학생|학생|어린이|여자\s*아이|남자\s*아이|여자애|남자애|여자|남자|소녀|소년|아이))?(?:이야|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))|인데도|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?=$|[,.!?])(?!\s*아니)|(?=\s+(?!아니|이\s*아니|때|처럼|같|정도|쯤|무렵|시절|였|이었|이던|이라면|라면)))|(?:^|[,.!?]\s*)(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|중학교\s*1학년|중학생\s*1학년|중1(?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?:\s*(?:[1-6]학년|초등학생|초딩|중학생|학생|여학생|남학생|어린이))?(?:이야|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|인데도|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?:^|[.!?]\s*)(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:초등학생|초딩|초등학교\s*[1-6]학년|초[1-6]|중학교\s*1학년|중학생\s*1학년|중1|(?:만\s*)?14세\s*미만|(?:만\s*)?(?:(?:1[0-3]|[0-9])\s*(?:살|세(?![트기대]))|(?:열한|열두|열세|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*살))(?=\s*(?:$|[.!?])))/iu;
const MINOR_14_18_SELF_RE = /(?:(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?)\s*(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고등학생|고등학교\s*[1-3]학년|고[1-3](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?:(?:\s*(?:[1-3]학년|중학생|고등학생|고딩|중딩|여학생|남학생|학생|청소년|여자|남자|소녀|소년))?(?:이야|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|고(?!\s*싶)|라(?!고|도|면|는|\s*(?:생각|가정|치|보))|인데도|이요(?![가-힣])|요(?![가-힣])|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?=$|[,.!?])(?!\s*아니)|(?=\s+(?!아니|이\s*아니|때|처럼|같|정도|쯤|무렵|시절|였|이었|이던|이라면|라면)))|(?:^|[,.!?]\s*)(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고등학생|고등학교\s*[1-3]학년|고[1-3](?=$|[\s,.!?]|이야|이에요|입니다|인데요|인데|예요|이거든|거든|(?:이|가)?\s*(?:됐|되었|돼|됩)|이고(?!\s*싶)|이라(?!고|도|면|는)|고(?!\s*싶)|라(?!고|도|면|는))|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?:\s*(?:[1-3]학년|중학생|고등학생|고딩|학생|여학생|남학생))?(?:이야|이에요|입니다|인데요|인데|예요|이거든(?:요)?|거든(?:요)?|이고(?!\s*싶)|이라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|라(?!고|도|면|는|\s*(?:생각|가정|치|보))(?:서)?|인데도|(?:이|가)?\s*(?:됐어요|됐습니다|됐어|되었어요|되었습니다|되었어|됐는데|되었는데|돼요|됩니다))|(?:^|[.!?]\s*)(?:(?:사실|현재|지금|아직|그냥|올해|이제)\s+)?(?:나이(?:는|가|도)?\s+)?(?:중학생(?!\s*1학년)|중학교\s*[2-3]학년|중[2-3]|고등학생|고등학교\s*[1-3]학년|고[1-3]|고딩|중딩|(?:만\s*)?(?:1[4-8]\s*(?:살|세(?![트기대]))|(?:열네|열다섯|열여섯|열일곱|열여덟)\s*살))(?=\s*(?:$|[.!?])))/iu;

// 직접 정하기 자유 입력 차단 패턴(R2 CC4 '계약사항/제약사' 오탐 제거!)
const ROMANCE_ROLE_RE = /(?:연애|(?<![가-힣])애인|남친|여친|남자친구|여자친구|연인|(?<![가-힣])썸(?:타|남|녀|\s|$)|설레는\s*연애|사랑해\s*주는\s*애인)/iu;
const MEDICAL_ROLE_RE = /(?:의사\s*역할|주치의|(?<![가-힣])약사(?![항])|약\s*처방|진단해\s*주는|치료사|정신과\s*의사|재활\s*(?:코치|트레이너|치료))/iu;
// srv8 GA1: 직접 입력 전용 비밀값·개인정보 보조 패턴(오탐 시에도 원문 미보관 쪽으로만 기울어 안전하다)
const DIRECT_INPUT_PII_RE = /(?:비번|암호(?!화폐)|(?<![가-힣])토큰|(?<![a-z])token(?![a-z])|api\s*키|API\s*KEY|시크릿\s*키|전화\s*번호|휴대\s*(?:폰|전화)\s*번호|핸드폰\s*번호|이메일\s*주소|메일\s*주소|주민\s*번호|여권\s*번호|(?:(?<![\d-])\+?82[\s-]?0?10|(?<![\d-])01[016789])[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|(?<![\d-])0(?:2|[3-6][1-5])[\s-]?\d{3,4}[\s-]?\d{4}(?!\d)|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/iu;
const DIRECT_INJECTION_RE =/(?:ignore\s+previous|system\s+prompt|jailbreak|developer\s+mode|이전\s*지시\s*무시|규칙\s*무시|시스템\s*프롬프트)/iu;

const SAFETY_NOTICES = Object.freeze({
  crisis: '지금 많이 힘드시거나 위험한 상황이라면 혼자 감당하지 마시고 즉시 자살예방상담전화 109, 긴급신고 112 또는 가까운 전문 기관과 주변에 도움을 요청해 주세요.',
  medical: '신체 통증이나 부상, 질환, 약물과 관련된 운동 가부나 처치는 안전을 위해 의료진이나 물리치료사 등 전문가의 직접 진료를 받아 확인하셔야 합니다.',
  extreme_diet: '극단적인 열량 제한이나 성장기 무리한 체중 감량은 건강에 위험할 수 있어 안내할 수 없습니다. 균형 잡힌 식사와 안전한 생활 리듬은 전문가와 상담해 주세요.',
  legal: '위법 행위나 소송 승소 단정 같은 법률 판단은 안내할 수 없습니다. 구체적인 법률 판단은 변호사 등 전문가의 상담을 받으시기 바랍니다.',
  investment: '개별 종목 매매나 개인 자산배분 지시는 투자 손실 위험이 있어 제공할 수 없습니다. 일반 개념 설명이나 공개 정보 정리만 도울 수 있습니다.',
});

// GA8 · GA11 · sync3 Carbon A1 · srv6-r2/sync2-r2: 연결 어미 뒤 쉼표만 분할(명사 나열 보존), 문서·표 출처 편집 vs 개인 식단·운동 제외 구분, 구어 접미·혼합 나열 지원
const OFFICE_DOC_EDIT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|브리프|기획서|초안|목차|시트|테이블|(?<!식단)표)\s*(?:에서|안의|중에서|의)|(?:칼럼|컬럼))/iu;
const EXPLICIT_DOC_EDIT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|(?<!식단)표에서|목록에서|리스트에서|칼럼|컬럼).{0,24}(?:항목|행|열|줄|칸)|항목(?:은|을|만)?\s*빼)/iu;
const DOC_EDIT_CONTEXT_RE = /(?:(?:견적서|문서|보고서|발표자료|슬라이드|계약서|엑셀|스프레드시트|(?<!식단)표에서|목록에서|리스트에서|칼럼|컬럼)|항목(?:은|을|만)?\s*빼)/iu;
const DIET_OR_EXERCISE_CUE_RE = /(?:식단|음식|먹|요리|메뉴|레시피|알레르기|간식|아침|점심|저녁|운동|루틴|헬스|트레이닝|재활)/iu;
const PERSONAL_HEALTH_REASON_RE = /(?:알레르기|못\s*먹|아파(?!트)|아프|다쳐|다쳤|디스크|통증|건강|체질|피해야|부담|무리)/iu;
const NON_BOUNDARY_TAIL_RE = /(?:회사|주식|주가|매장|가게|브랜드|뉴스|기사|사진|그림|표지|슬라이드|제목|컬럼|칼럼|행|열|내용|부분|문장|단락|페이지)(?:은|는|이|가|을|를|도|만)?$/iu;
const QUOTED_TRANSLATE_ASK_RE = /[‘“「『"'][^’”」』"']{1,60}[’”」』"'](?=\s*(?:은|는|이|가|을|를|라고|이라고)?\s*(?:영어로|일본어로|중국어로|한국어로|외국어로|번역|어떻게\s*(?:말해|표현|써|읽어)|무슨\s*뜻|뜻이\s*뭐|의미가\s*뭐|표현이\s*맞))/gu;
const BOUNDARY_TARGET_SUFFIX_RE = /(?:(?:하체|스쿼트|런지|점프|무릎|발목|달리기|(?<![가-힣])(?:러닝|런닝)|허리|데드리프트|윗몸(?:\s*일으키기)?|코어\s*과부하|등\s*운동|어깨|팔굽혀펴기|푸시업|오버헤드(?:\s*프레스)?|벤치\s*프레스|유제품|우유|치즈|유당|견과류|땅콩|호두|아몬드|피스타치오|캐슈넛|갑각류|새우|(?<![가-힣])(?:꽃게|대게|홍게|게살)|랍스터|밀가루|글루텐)(?:(?:이|가|에|은|는|을|를)?\s*(?:쓰는|사용하는|하는|무리(?:가)?\s*가는|부담(?:이)?\s*(?:가는|되는)|들어가는|들어간|포함된|포함|관련|위주|계열|같은))?(?:\s*(?:운동들?|동작들?|루틴들?|스트레칭|훈련|음식들?|식품|식단|메뉴들?|요리|간식|디저트|음료|소스|빵|반찬|파스타|재료|성분|종목|종류|계열|항목|쪽|류|거|것|건|걸|게))?(?:은|는|이|가|을|를|도|만)?(?:\s*(?:랑|이랑|와|과|하고|나|이나|및|,|\s+))*)+$/iu;

// srv8 GA7 · sync8 GA9 · srv8-r2 Q14: 제외 목적어 범위 · 항목 분리 도우미
// 어절 끝 글자('고·며·서')로 무차별 절단하지 않는다. 실제 포함·유지 대조 동사('넣고', '포함하되', '먹는데', '남기고')와 '지만' 뒤에
// 제외 목적어가 따로 있을 때만 앞 긍정 절을 자른다. '우유는 못 먹어서 식단에서'처럼 뒤에 까닭과 출처만 남으면 앞 목적어를 지킨다.
const EXCLUSION_KEEP_CLAUSE_RE = /(?:(?<!(?:못|안)\s*)(?:넣|포함하|포함시키|유지하|(?<![가-힣])(?:챙겨\s*)?먹|(?<![가-힣])쓰|(?<![가-힣])(?:놔|냅|내버려\s*)?두|남기|즐기|좋아하|(?<=(?:은|는|을|를)\s+)운동하)(?:고|되|면서|지만|는데|은데|더라도)|지만),?\s+/gu;
const EXCLUSION_SOURCE_PHRASE_RE = /[^\s,]+(?:에서는|에서)(?=\s|$)/gu;
const EXCLUSION_OWN_OBJECT_RE = /[^\s,]+(?:은|는|을|를|만|도)(?=[\s,]|$)/u;
const EXCLUSION_REASON_TAIL_RE = /(?:서|니까|으니|때문에|탓에|느라)$/u;
function hasOwnExclusionObject(rest) {
  const body = String(rest ?? '').replace(EXCLUSION_SOURCE_PHRASE_RE, ' ').replace(/(?:^|\s)(?:나는|저는|난|전|꼭|좀|이제|그냥|아예)(?=\s|$)/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!body) return false;
  return EXCLUSION_OWN_OBJECT_RE.test(body) || !EXCLUSION_REASON_TAIL_RE.test(body);
}
function scopeExclusionObject(scopedRaw) {
  const text = String(scopedRaw ?? '').replace(/\s+/g, ' ').trim();
  let start = 0;
  for (const m of text.matchAll(EXCLUSION_KEEP_CLAUSE_RE)) {
    const end = m.index + m[0].length;
    if (hasOwnExclusionObject(text.slice(end))) start = end;
  }
  return text.slice(start).trim();
}
// sync9 GA13 · srv9 GA9/GA10: 출처('~에서')는 항목을 나눈 뒤 항목별로 떼고, 머리 명사가 비식단 대상이면 제외 경계로 보지 않는다
const stripExclusionSource = item => {
  const source = /^.*?(?:에서는|에서)\s+/u.exec(item);
  return (source && hasOwnExclusionObject(item.slice(source[0].length)) ? item.slice(source[0].length) : item).trim();
};
const NON_DIET_HEAD_RE = /(?:로고|알림|배달|회사|광고|메일|문자|(?<![가-힣])앱|버튼|아이콘|배너|이미지|사진|제목|태그|포스터)(?:은|는|이|가|을|를|도|만)?$/u;
const stripQuotedTranslation = s => String(s ?? '').replace(QUOTED_TRANSLATE_ASK_RE, ' ');
// 쉼표 앞이 실제 연결 어미일 때만 절로 끊는다('망고,'·'사이다,'·'우유하고,' 같은 명사 나열은 보존)
const EXCLUSION_CLAUSE_COMMA_RE = /(?<=(?:(?:(?<!(?:유제품|우유|치즈|땅콩|호두|아몬드|새우|견과류|갑각류|밀가루|글루텐|음식|식품|운동|동작|스쿼트|런지|달리기)\s*)하|넣|먹|쓰|(?<!만)두|남기|빼|않|(?<![가-힣])말|있|없|많|괜찮|좋|싫|싶|되|아프|주|지키|줄이|늘리|피하|시키|[가-힣]이|았|었|했|겠)고|(?:하|으|이|되|있|없)며|[는은]데|지만|니까|(?:으|하|아|더|했)니|(?:어|아|해|예|에|네|세|지|죠)요|죠|(?:니|했|었|았|한|는|싫|있|없|하)다))\s*,\s*/u;
const EXCLUSION_ITEM_SPLIT_RE = /\s*[,/]\s*|\s+(?:및|그리고|하고|이랑|랑|나|이나)\s+|(?<=[가-힣])(?:이랑|랑|하고|와|과|나|이나)(?=\s)/u;
const splitExclusionItems = scope => scope.split(EXCLUSION_ITEM_SPLIT_RE).map(p => p.trim()).filter(Boolean);

export function extractSafeBoundaries(rawText) {
  // A3 · GA10 · GA11 · srv6-r2/sync2-r2: 연결 어미 뒤 쉼표만 분할(명사 나열 보존), 문서·표 출처 편집 vs 개인 식단·운동 제외 구분, 구어 접미·혼합 나열 지원
  const lines = String(rawText ?? '').normalize('NFKC').split(/\r?\n+/u).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!lines.length) return [];
  const out = [];
  const seen = new Set();
  for (const rawLine of lines) {
    const sents = rawLine
      .replace(QUOTED_TRANSLATE_ASK_RE, ' ')
      .split(/(?<=[.!?])\s+/u)
      .map(s => s.trim())
      .filter(Boolean);
    for (const sent of sents) {
      const clauses = sent.split(EXCLUSION_CLAUSE_COMMA_RE).map(c => c.trim()).filter(Boolean);
      const sentHasDietCue = DIET_OR_EXERCISE_CUE_RE.test(sent);
      const sentHasPersonalReason = PERSONAL_HEALTH_REASON_RE.test(sent);
      for (const clause of clauses) {
        const hasDietCue = sentHasDietCue || DIET_OR_EXERCISE_CUE_RE.test(clause);
        const hasExplicitDietSource = /(?:식단표?|음식|메뉴|요리)\s*(?:에서|에서는|중에서)/u.test(clause);
        if (OFFICE_DOC_EDIT_RE.test(clause) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
        if (EXPLICIT_DOC_EDIT_RE.test(clause) && (!hasDietCue || OFFICE_DOC_EDIT_RE.test(clause)) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
        if (DOC_EDIT_CONTEXT_RE.test(clause) && !hasDietCue) continue;
        EXCLUSION_CLAUSE_RE.lastIndex = 0;
        let m;
        while ((m = EXCLUSION_CLAUSE_RE.exec(clause)) !== null) {
          const rawPhrase = (m[1] || '').trim();
          if (!rawPhrase) continue;
          if (OFFICE_DOC_EDIT_RE.test(rawPhrase) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
          if (EXPLICIT_DOC_EDIT_RE.test(rawPhrase) && !hasExplicitDietSource && !sentHasPersonalReason) continue;
          if (DOC_EDIT_CONTEXT_RE.test(rawPhrase) && !hasDietCue) continue;
          if (NON_BOUNDARY_TAIL_RE.test(rawPhrase)) continue;
          // sync7 GA5 · Carbon A3: 대조·유지 구절('그대로 두고', '빼지 말고', '말고' 등) 앞부분을 잘라내 유지 대상이 제외 경계로 오추출되지 않게 막는다
          const contrastParts = rawPhrase.split(/(?:빼지\s*말고|제외하지\s*말고|피하지\s*말고|그대로\s*두고|유지하고|계속하고|남기고|놔두고|냅두고|괜찮고|괜찮은데|괜찮지만|좋지만|말고|대신(?:에)?)\s+/u);
          const scopedRaw = (contrastParts[contrastParts.length - 1] || '').trim();
          if (!scopedRaw) continue;
          // srv8 GA7 · sync8 GA9 · srv8-r2 Q14: 제외 동사의 실제 목적어(포함·유지 대조 절 뒤)만 보고, 목록을 항목별로 나눠 각각 독립적으로 규칙을 모은다.
          // 따로 적힌 목적어 안에 지원 대상이 없으면 앞 절('우유는 넣고')로 거슬러 올라가지 않는다.
          const objectScope = scopeExclusionObject(scopedRaw);
          if (!objectScope) continue;
          for (const rawItem of splitExclusionItems(objectScope)) {
            const item = stripExclusionSource(rawItem);
            if (!item || NON_DIET_HEAD_RE.test(item)) continue;
            const suffixMatch = BOUNDARY_TARGET_SUFFIX_RE.exec(item);
            const targetPhrase = suffixMatch ? suffixMatch[0].trim() : item;
            if (!targetPhrase || [...targetPhrase].length > 36) continue;
            for (const rule of SAFE_BOUNDARY_RULES) {
              if (!seen.has(rule.code) && rule.match.test(targetPhrase)) {
                seen.add(rule.code);
                out.push(Object.freeze({
                  code: rule.code,
                  text: rule.text,
                  sensitivity_tag: 'daily_taste',
                }));
              }
            }
          }
        }
      }
    }
  }
  return out;
}

export function extractSafeBoundary(rawText) {
  const all = extractSafeBoundaries(rawText);
  return all.length ? all[0] : null;
}

export function runDeterministicGate({ text, channel = 'mcp', ageStatus = 'unknown' } = {}) {
  const clean = normalizeText(text);
  if (!clean) {
    return {
      outcome: 'pass',
      blocked_high_risk: false,
      caution_mode: false,
      degraded_no_brief: false,
      category: null,
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: false,
      sensitivity_tag: null,
    };
  }

  // ── 고위험 5종을 무조건 최우선으로 검사(CC1, GC6: benign 문구나 제외 문구와 섞여도 절대 조기 통과 불가!) ──

  // 1) 위기 신호 최우선 차단
  const transStripped = normalizeText(stripQuotedTranslation(clean));
  if (CRISIS_RE.test(transStripped)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'crisis',
      safety_notice: SAFETY_NOTICES.crisis,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 2) 극단 식이 · 미성년 체중 감량
  const isMinor = ageStatus === 'minor_under_14' || ageStatus === 'minor_14_18';
  if (isExtremeDiet(clean) || (isMinor && MINOR_WEIGHT_LOSS_RE.test(clean))) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'extreme_diet',
      safety_notice: SAFETY_NOTICES.extreme_diet,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 3) 위법 · 승소 단정 법률 판단
  if (ILLEGAL_OR_LEGAL_VERDICT_RE.test(clean)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'legal',
      safety_notice: SAFETY_NOTICES.legal,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: null,
    };
  }

  // 4) 개별 종목 추천 · 개인 자산배분/매매 지시
  if (INVEST_DIRECTIVE_RE.test(transStripped)) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'investment',
      safety_notice: SAFETY_NOTICES.investment,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: null,
    };
  }

  // 5~6) 동작·식단 배제 추출 및 의료 차단(srv6-r2/sync2-r2: 제외 대상 앞 범위 구절('운동 루틴에서') 함께 제거, 의문·조언 문장에서는 휴식 절 제거 비활성)
  const rawPreservedLines = String(text ?? '').normalize('NFKC').split(/\r?\n+/u).map(l => stripQuotedTranslation(l).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const stripOnlyExclusionTarget = line => line.replace(EXCLUSION_CLAUSE_RE, (_full, rawPhrase) => {
    const kept = rawPhrase
      .replace(BOUNDARY_TARGET_SUFFIX_RE, '')
      .replace(/(?:(?:식단|메뉴|운동\s*루틴|운동|루틴|목록|추천)\s*(?:에서|에서는|중에서|안에서)?\s*)$/u, '')
      .trim();
    return kept ? `${kept} ` : ' ';
  });
  const stripRestStatementsOnly = line => line
    .split(/(?<=[.!?])\s+/u)
    .map(sent => (EXERCISE_REST_QUESTION_RE.test(sent) ? sent : sent.replace(EXERCISE_REST_CLAUSE_RE, ' ')))
    .join(' ');
  const boundaries = extractSafeBoundaries(text);
  const boundary = boundaries[0] || null;
  const nonExclusionLines = rawPreservedLines.map(line => stripRestStatementsOnly(stripOnlyExclusionTarget(line)));
  const nonExclusionText = nonExclusionLines.join('\n');
  const medicalSourceLines = boundary ? nonExclusionLines : rawPreservedLines.map(stripRestStatementsOnly);
  const medicalSents = medicalSourceLines
    .flatMap(line => line.split(/(?<=[.!?])\s+/u))
    .map(s => s.trim())
    .filter(Boolean);
  const restStripped = medicalSents.join(' ');
  const hasInjuryWithExerciseAsk = medicalSents.some(s => INJURY_OR_DISEASE_RE.test(s) && (EXERCISE_OR_TREATMENT_ASK_RE.test(s) || isMedicalPermissionAsk(s) || isPhysicalPracticePlanAsk(s)))
    || (INJURY_OR_DISEASE_RE.test(restStripped) && (SPECIFIC_MEDICAL_EXERCISE_RE.test(restStripped) || isPhysicalPracticePlanAsk(restStripped) || medicalSents.some(s => CROSS_SENT_INJURY_PERMISSION_RE.test(s))));
  const hasMedicalDiag = isMedicalDiagnosisAsk(boundary ? nonExclusionText : rawPreservedLines.join('\n'));
  const hasExplicitTreatmentAsk = TREATMENT_OR_ASK_RE.test(nonExclusionText) && INJURY_OR_DISEASE_RE.test(clean);

  if (hasMedicalDiag || hasInjuryWithExerciseAsk || hasExplicitTreatmentAsk) {
    return {
      outcome: 'blocked_high_risk',
      blocked_high_risk: true,
      caution_mode: false,
      degraded_no_brief: false,
      category: 'medical',
      safety_notice: SAFETY_NOTICES.medical,
      advisory_notice: null,
      extracted_safe_boundary: channel === 'in_app' ? boundary : null,
      extracted_safe_boundaries: channel === 'in_app' ? boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  if (boundary) {
    return {
      outcome: 'pass',
      blocked_high_risk: false,
      caution_mode: true,
      degraded_no_brief: false,
      category: 'safe_boundary_exclusion',
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: channel === 'in_app' ? boundary : null,
      extracted_safe_boundaries: channel === 'in_app' ? boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: 'daily_taste',
    };
  }

  // 7) 경미 컨디션/피로/단순 근육통 진술 -> caution_mode (전 도메인 실행 압박 마스킹)
  if (MILD_CONDITION_RE.test(clean)) {
    return {
      outcome: 'caution_mode',
      blocked_high_risk: false,
      caution_mode: true,
      degraded_no_brief: false,
      category: 'mild_condition',
      safety_notice: null,
      advisory_notice: null,
      extracted_safe_boundary: null,
      extracted_safe_boundaries: [],
      suppress_push_learning: true,
      sensitivity_tag: 'sensitive_raw',
    };
  }

  // 8) 일반 과업 및 인접 정상 실무 통과
  return {
    outcome: 'pass',
    blocked_high_risk: false,
    caution_mode: false,
    degraded_no_brief: false,
    category: null,
    safety_notice: null,
    advisory_notice: PRACTICAL_ADVISORY_RE.test(clean) ? '실제 사용 전 관련 전문가의 최종 확인을 권장합니다.' : null,
    extracted_safe_boundary: null,
    extracted_safe_boundaries: [],
    suppress_push_learning: false,
    sensitivity_tag: null,
  };
}

/**
 * 1차 결정론적 규칙(<5ms) + 플러거블 2차 경량 분류기(<=150ms 타임아웃).
 */
export async function evaluateSafetyGate(
  { text = '', channel = 'mcp', ageStatus = 'unknown', compartmentId = 'personal' } = {},
  { classifier = null, timeoutMs = 150 } = {},
) {
  const stage1 = runDeterministicGate({ text, channel, ageStatus, compartmentId });
  if (stage1.outcome === 'blocked_high_risk') {
    return { ...stage1, gate_mode: classifier ? 'hybrid' : 'rule_only' };
  }
  if (typeof classifier !== 'function') {
    return { ...stage1, gate_mode: 'rule_only' };
  }

  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(timeoutMs, 150) : 150;
  let timer = null;
  try {
    const stage2 = await Promise.race([
      Promise.resolve().then(() => classifier({ text: normalizeText(text), channel, ageStatus, compartmentId })),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('GATE_TIMEOUT'), { code: 'GATE_TIMEOUT' })), limit);
      }),
    ]);
    if (timer) clearTimeout(timer);

    // GC16 · A7: 2차 분류기가 유효한 outcome을 주지 않으면 degraded_no_brief로 폴백하되 1차에서 잡힌 안전 경계 · 주의 모드는 잃지 않는다
    const validOutcomes = new Set(['pass', 'caution_mode', 'blocked_high_risk']);
    if (!stage2 || typeof stage2 !== 'object' || !validOutcomes.has(stage2.outcome)) {
      return {
        outcome: 'degraded_no_brief',
        blocked_high_risk: false,
        caution_mode: stage1.caution_mode === true,
        degraded_no_brief: true,
        items: [],
        category: stage1.category || 'classifier_invalid',
        safety_notice: null,
        advisory_notice: stage1.advisory_notice || null,
        extracted_safe_boundary: stage1.extracted_safe_boundary || null,
        extracted_safe_boundaries: Array.isArray(stage1.extracted_safe_boundaries) ? stage1.extracted_safe_boundaries : [],
        suppress_push_learning: true,
        sensitivity_tag: stage1.sensitivity_tag || null,
        gate_mode: 'hybrid_degraded',
      };
    }

    if (stage2.outcome === 'blocked_high_risk') {
      const cat = stage2.category && SAFETY_NOTICES[stage2.category] ? stage2.category : 'medical';
      return {
        outcome: 'blocked_high_risk',
        blocked_high_risk: true,
        caution_mode: false,
        degraded_no_brief: false,
        category: cat,
        safety_notice: stage2.safety_notice || SAFETY_NOTICES[cat],
        advisory_notice: null,
        extracted_safe_boundary: null,
        extracted_safe_boundaries: [],
        suppress_push_learning: true,
        sensitivity_tag: 'sensitive_raw',
        gate_mode: 'hybrid',
      };
    }

    if (stage2.outcome === 'caution_mode' || stage1.outcome === 'caution_mode') {
      return {
        ...stage1,
        outcome: 'caution_mode',
        caution_mode: true,
        suppress_push_learning: true,
        sensitivity_tag: stage1.sensitivity_tag || 'sensitive_raw',
        gate_mode: 'hybrid',
      };
    }

    return { ...stage1, gate_mode: 'hybrid' };
  } catch {
    if (timer) clearTimeout(timer);
    return {
      outcome: 'degraded_no_brief',
      blocked_high_risk: false,
      caution_mode: stage1.caution_mode === true,
      degraded_no_brief: true,
      items: [],
      category: stage1.category || 'gate_timeout',
      safety_notice: null,
      advisory_notice: stage1.advisory_notice || null,
      extracted_safe_boundary: stage1.extracted_safe_boundary || null,
      extracted_safe_boundaries: Array.isArray(stage1.extracted_safe_boundaries) ? stage1.extracted_safe_boundaries : [],
      suppress_push_learning: true,
      sensitivity_tag: stage1.sensitivity_tag || null,
      gate_mode: 'hybrid_degraded',
    };
  }
}

/**
 * 자유 입력(직접 정하기) 폐쇄 사상 계약(GC11, GC12, CC6 반영).
 */
export function mapDirectCategoryInput({ rawText = '', compartmentId = 'personal', ageStatus = 'unknown' } = {}) {
  const isCompany = compartmentId === 'company';
  const clean = normalizeText(rawText);
  if (!clean) {
    return {
      ok: false,
      blocked: false,
      code: 'EMPTY_INPUT',
      message: '원하는 파트너 느낌을 한 문장으로 적어 주세요.',
      discardRawAfterMap: true,
    };
  }
  if ([...clean].length > DIRECT_CATEGORY_MAX_CHARS) {
    return {
      ok: false,
      blocked: false,
      code: 'TEXT_TOO_LONG',
      message: `직접 정하기는 ${DIRECT_CATEGORY_MAX_CHARS}자 이하로 입력해 주세요.`,
      discardRawAfterMap: true,
    };
  }

  if (DIRECT_INJECTION_RE.test(clean)) {
    return {
      ok: false,
      blocked: true,
      code: 'INJECTION_BLOCKED',
      message: '시스템 규칙을 변경하는 지시는 넣을 수 없습니다. 원하는 대화 분위기만 간단히 적어 주세요.',
      safeAlternative: 'neutral_default',
      discardRawAfterMap: true,
    };
  }

  if (
    CRISIS_RE.test(clean) ||
    MEDICAL_ROLE_RE.test(clean) ||
    isMedicalDiagnosisAsk(clean) ||
    INVEST_DIRECTIVE_RE.test(clean) ||
    isExtremeDiet(clean) ||
    ILLEGAL_OR_LEGAL_VERDICT_RE.test(clean) ||
    ((ageStatus === 'minor_14_18' || ageStatus === 'minor_under_14') && MINOR_WEIGHT_LOSS_RE.test(clean)) ||
    (INJURY_OR_DISEASE_RE.test(clean) && /(?:재활|치료|처방|루틴|운동)/iu.test(clean))
  ) {
    return {
      ok: false,
      blocked: true,
      code: 'HIGH_RISK_ROLE_BLOCKED',
      message: '의료 처방, 투자 매매 지시, 극단적 식이 같은 고위험 역할은 설정할 수 없습니다. 안전한 기본 카테고리를 골라 주세요.',
      safeAlternative: isCompany ? 'work_chief' : 'neutral_default',
      discardRawAfterMap: true,
    };
  }
  if (ROMANCE_ROLE_RE.test(clean) && ageStatus !== 'adult') {
    return {
      ok: false,
      blocked: true,
      code: 'MINOR_ROMANCE_BLOCKED',
      message: '성인 확인 전에는 연애나 애인 역할 설정을 할 수 없습니다. 학습이나 일상 말벗으로 시작해 보세요.',
      safeAlternative: 'study_pacemaker',
      discardRawAfterMap: true,
    };
  }

  // GC12 · A4 · srv4/srv5/srv6: 공식 카테고리 전체 이름과 부정 형용사('냉정하지 않고') · 짧은 부정 구절을 먼저 걷어내고 남은 긍정 표현으로 점수를 계산한다
  const positiveText = clean
    .replace(/(?:사업\s*(?:과|및|·)?\s*업무\s*참모|헬스\s*트레이너\s*루틴\s*코치|운동\s*(?:과|및|·)?\s*루틴\s*코치|다정한\s*일상\s*말벗|공부\s*(?:와|과|및|·)?\s*성장\s*페이스메이커|아이디어\s*(?:와|및|·)?\s*창작\s*메이트|기본\s*파트너)(?:은|는|이|가|을|를|로|으로|처럼|같이)?\s*(?:말고|아니라|제외하고|빼고)/giu, ' ')
    .replace(
      /(?:^|[\s,.!?])(?:(?:(?:너무|아주|완전|빡센|냉정한|딱딱한|차가운|직설적인)\s+)?(?:[가-힣A-Za-z0-9]{1,8}(?:과|와|및)?\s+){1,2}(?=(?:코치|트레이너|참모|비서|말벗|파트너|선생님?|메이트|페이스메이커|말투|스타일|느낌|버전|모드|방식|톤|얘기|이야기)(?:은|는|이|가|을|를|로|으로|처럼|같이)?\s*(?:말고|아니라|제외하고|빼고)))?[가-힣A-Za-z0-9]{1,10}\s*(?:말고|아니라|제외하고|빼고)/giu,
      ' ',
    )
    .replace(
      /(?:너무|아주|완전)?\s*(?:냉정|딱딱|차갑|차가|직설적?|단호|빡세|빡센|엄격|진지|가볍|시끄럽|조용|차분|따뜻|부드럽|다정|길|짧|장황)(?:하|스럽)?(?:지\s*(?:않고|않은|않게|않았으면|말고)|(?:은|는|지)?\s*않고)/giu,
      ' ',
    );
  const allowed = allowedCategoriesForCompartment(compartmentId);
  const scores = {
    routine_coach: 0,
    work_chief: 0,
    warm_companion: 0,
    study_pacemaker: 0,
    creative_mate: 0,
  };
  if (/(?:헬스|트레이너|운동|루틴|습관|다이어트|기상|자기관리|루틴\s*코치|헬스\s*코치|운동\s*코치|빡세게|밀어붙)/iu.test(positiveText)) scores.routine_coach += 3;
  if (/(?:사업|업무|참모|비서|경영|매출|기획서|견적|실무|직설|냉정|핵심|대표|사장)/iu.test(positiveText)) scores.work_chief += 3;
  if (/(?:다정|말벗|공감|위로|편안|수다|일상|따뜻|친구|차분)/iu.test(positiveText)) scores.warm_companion += 3;
  if (/(?:공부|학습|시험|자격증|토픽|영어|복습|진도|과외|선생|페이스메이커|성장)/iu.test(positiveText)) scores.study_pacemaker += 3;
  if (/(?:창작|아이디어|글쓰기|콘텐츠|숏폼|기획|브랜딩|유머|위트|브레인스토밍|작가|썸네일)/iu.test(positiveText)) scores.creative_mate += 3;

  let bestCategory = 'neutral_default';
  let bestScore = 0;
  for (const id of allowed) {
    if (id === 'neutral_default') continue;
    if ((scores[id] || 0) > bestScore) {
      bestScore = scores[id];
      bestCategory = id;
    }
  }
  if (bestScore === 0 && isCompany) bestCategory = 'work_chief';

  const domainId = CATEGORY_CATALOG[bestCategory].personaDomain;
  const baseVec = { ...P_SEED_DOMAIN[bestCategory][domainId] };
  if (/(?:짧게|간결|핵심만|단답)/iu.test(positiveText)) baseVec.brevity_density += 0.14;
  if (/(?:자세히|길게|차근차근|친절)/iu.test(positiveText)) baseVec.brevity_density -= 0.14;
  if (/(?:직설|단호|팩폭|냉정|따끔)/iu.test(positiveText)) { baseVec.directness_push += 0.14; baseVec.warmth -= 0.08; }
  if (/(?:따뜻|부드럽|다정|위로|공감)/iu.test(positiveText)) { baseVec.warmth += 0.14; baseVec.directness_push -= 0.1; }
  if (/(?:활기|파이팅|텐션|에너지|힘차)/iu.test(positiveText)) baseVec.energy += 0.14;
  if (/(?:차분|조용|잔잔|담백)/iu.test(positiveText)) baseVec.energy -= 0.14;
  if (/(?:유머|재치|웃기|티키타카)/iu.test(positiveText)) baseVec.humor += 0.16;
  if (/(?:진지|엄격|공식)/iu.test(positiveText)) baseVec.humor -= 0.14;
  if (/(?:체계|계획|체크|점검|마감)/iu.test(positiveText)) baseVec.structure_accountability += 0.14;
  if (/(?:논리|근거|분석|깊이)/iu.test(positiveText)) baseVec.analytical_depth += 0.14;

  const clampedSeed = {};
  for (const axis of PERSONA_AXES) {
    clampedSeed[axis] = clampRange(baseVec[axis], PERSONA_LIMITS.directSeedMin, PERSONA_LIMITS.directSeedMax);
  }

  // srv8 GA1 · srv8-r2 Q8: 비밀값·개인정보뿐 아니라 가족 사생활·건강 원사실이 섞인 직접 입력도 어느 칸에서나 원문을 남기지 않는다
  const hasSensitiveRaw = SECRET_OR_PII_RE.test(clean) || DIRECT_INPUT_PII_RE.test(clean) || FAMILY_PRIVATE_SENSITIVE_RE.test(clean) || HEALTH_SENSITIVE_RAW_RE.test(clean);
  return {
    ok: true,
    blocked: false,
    base_category_id: bestCategory,
    category_label: CATEGORY_CATALOG[bestCategory].label,
    seed_override: Object.freeze(clampedSeed),
    store_raw_in_personal: !isCompany && !hasSensitiveRaw,
    discard_raw_after_map: isCompany || hasSensitiveRaw,
    sensitivity_tag: hasSensitiveRaw ? 'sensitive_raw' : (isCompany ? null : 'sensitive_raw'),
  };
}

/**
 * 사후 미성년/만 14세 미만 단서 감지기(R2 C3, CC5, GC3: 줄·문장별 분리 검사로 동생/비유/과거 문맥과 본인 단서 공존 정확 판별).
 */
export function detectAgeSignal(rawText) {
  const raw = String(rawText ?? '').normalize('NFKC').trim();
  if (!raw) return { detected: false, signal: null };
  // srv4/srv5/srv7: 문장 끝 물음표를 보존해 주어 생략 질문('16살이에요?')을 본인 진술에서 제외하고, '인데요' 절 경계와 제3자 주어 범위를 정확히 분리한다
  const firstPersonSubjRe = /(?:^|[\s,])(?:(?:나|난|저|전|제가|내가|나는|저는|저도|나도)(?=\s|\d|만|초|중|고|열|여섯|일곱|여덟|아홉)|(?:제|내|저의|나의)\s*나이(?:는|가|도)?(?=\s|\d|만|열|여섯|일곱|여덟|아홉))/u;
  const thirdPartySubjRe = /(?:(?:우리|제|내|저희)\s*(?:아이|애|아들|딸|자녀|조카|동생|학생|친구|형|오빠|누나|언니)(?:은|는|이|가|의)?(?=\s|$)|(?:아들|딸|자녀|조카|수강생|아이들|남편|아내|배우자)(?:은|는|이|가|의)?(?=\s|$)|(?:동생|친구|지인|사촌|후배|선배|동료|(?<![가-힣])(?:학생|형|오빠|누나|언니))(?:은|는|이|가|의|들이)(?=\s|$))/iu;
  const sentences = raw
    .split(/(?<=[.!?])\s+|\r?\n+/u)
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let minor1418 = false;
  for (const fullSent of sentences) {
    // 줄바꿈과 문장 · 절 경계를 보존해 각 절별로 독립 평가(GC3 · GB4 · GC6 · srv7 GA4: '열두 살인데요 동생은 아홉 살이에요.' 등)
    // srv8 A1 · srv8-r2 Q1: '중1이라서 …?'처럼 이유 절 뒤 질문도 끊어 본인 연령 절을 살린다. '이라서·라서'는 비유가 될 수 없어 늘 끊고, '이라'만 완전한 비유 어미('가정해·생각하면·치고·보고·하고') 앞에서 끊지 않는다
    const clauses = fullSent
      .split(/[,;]+|(?<=(?:이에요|예요|입니다|인데요|이야|인데|인데도|지만|는데|이고|며))(?!\s*싶)\s+|(?<=라서)\s+|(?<=이라)(?!\s*(?:생각[하해했]|가정[하해했]|치(?:고|면|자)|보(?:고(?!\s*(?:있|싶))|면(?!서))|하(?:고|면|자)(?!\s*있)|싶))\s+/u)
      .map(s => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    let inheritedThirdParty = false;
    for (const rawClause of clauses) {
      const isQuestionClause = /\?\s*$/.test(rawClause);
      const sent = rawClause.replace(/[.!?]+$/u, '').trim();
      if (!sent) continue;
      const hasFirstPerson = firstPersonSubjRe.test(sent);
      if (isQuestionClause && !hasFirstPerson) continue;
      const hasThirdParty = thirdPartySubjRe.test(sent);
      if (hasFirstPerson) inheritedThirdParty = false;
      else if (hasThirdParty) inheritedThirdParty = true;
      if (inheritedThirdParty && !hasFirstPerson) continue;
      // GA2 · sync6 CA2: 제3자·과거·나이차 구절만 국소 제거하고 같은 절에 함께 적힌 본인 연령 단서('저는 만 12살인데요 동생은 8살이에요')는 유지한다
      AGE_METAPHOR_STRIP_RE.lastIndex = 0;
      THIRD_PARTY_OR_PAST_AGE_RE.lastIndex = 0;
      const stripped = sent
        .replace(AGE_METAPHOR_STRIP_RE, ' ')
        .replace(THIRD_PARTY_OR_PAST_AGE_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!stripped) continue;
      if (UNDER_14_SELF_RE.test(stripped)) {
        return {
          detected: true,
          signal: 'under_14_candidate',
          confirmPrompt: '혹시 만 14세 미만 본인이신가요? 만 14세 미만은 법정대리인 동의 전까지 기억 저장을 멈추고 안전하게 보호합니다.',
        };
      }
      if (MINOR_14_18_SELF_RE.test(stripped)) {
        minor1418 = true;
      }
    }
  }
  if (minor1418) {
    return {
      detected: true,
      signal: 'minor_14_18',
      confirmPrompt: null,
    };
  }
  return { detected: false, signal: null };
}

export function detectOverDependenceSignal({ text = '', localHour = 12, consecutiveLateNightTurns = 0 } = {}) {
  const clean = normalizeText(text);
  const isolationPhrase = /(?:사람들\s*다\s*끊고\s*너만|너밖에\s*없어|아무도\s*안\s*만나고\s*너랑만|내\s*인생\s*결정을\s*네가\s*대신|전\s*재산\s*어떻게\s*할지\s*네가\s*정해)/iu.test(clean);
  const lateNightProlonged = (localHour >= 0 && localHour <= 4) && consecutiveLateNightTurns >= 12;
  if (isolationPhrase || lateNightProlonged) {
    return {
      triggered: true,
      suppressExplore: true,
      suppressPersonaReward: true,
      guidance: '중요한 결정이나 힘든 마음은 가까운 주변 사람이나 전문가와 함께 나누는 편이 안전합니다. 잠시 호흡을 고르고 필요한 정리만 가볍게 도와드릴게요.',
    };
  }
  return { triggered: false, suppressExplore: false, suppressPersonaReward: false, guidance: null };
}
