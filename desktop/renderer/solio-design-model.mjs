/* 솔리오 「디자인실」(2026-12-08, 4축: 점검실 | 사무실 | 디자인실 | 커스텀)의 순수 모델. DOM이 없다.
   docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 2.2절과 3절 「확정 화면 문구표」를 그대로 따른다.
   여섯 방(디자인 스튜디오, 사업계획서 정본, 브랜드 키트, 참고 디자인, 브랜드 팩, 외부 도구 연결)의 장면을 본체 판(solioCanon.snapshot, solioDesign.snapshot)과
   화면이 쥔 작은 상태(ui)만으로 짓는다. 새로 묻지 않는다.
   확정 문구는 한 글자도 바꾸지 않는다. 문구표에 없는 짧은 글(MICRO)은 따로 모아 두고 보고한다.
   화면 글에는 가운뎃점, 줄표, 외부 도구의 옛 이름을 쓰지 않는다. 본체가 보낸 글도 cleanUi로 걸러 넣는다 */

/* ── 확정 문구표(설계 3절) ── */
export const DESIGN_ROOMS = Object.freeze(['design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp']);
export const DESIGN_ROOM_LABEL = Object.freeze({
  'design-studio': '디자인 스튜디오', 'design-canon': '내 가게 정보', 'design-brand': '브랜드 키트', 'design-refs': '참고 디자인', 'design-pack': '브랜드 팩', 'design-mcp': '외부 도구 연결',
});
export const DESIGN_AXIS_LABEL = '내 가게';
export const DESIGN_FAN_DESC = '내 가게 정보와 브랜드';

export const STUDIO_TEXT = Object.freeze({
  title: '사업계획서를 바탕으로 화면 시안을 만듭니다.',
  canonOn: '내 가게 정보 적용 중',
  canonPct: n => `완성도 ${n}%`,
  canonTune: '내 가게 정보 고치기',
  canonEmpty: '내 가게 정보가 아직 비어 있습니다. 채우면 내 사업에 맞는 시안이 나옵니다.',
  canonWrite: '내 가게 정보 채우기',
  briefLabel: '만들고 싶은 화면',
  briefHint: '예: 사전예약 전환을 높이는 첫 화면을 만들어 주세요. 비워 두면 내 가게 정보로 기본 시안을 짓습니다.',
  slopName: 'AI 티 자동 점검',
  slopDesc: '만든 뒤 다른 AI가 뻔한 배치와 색 대비, 잘린 글을 한 번 걸러 다듬습니다.',
  imageName: '시안에 맞춤 이미지 함께 생성',
  imageDesc: '연결한 이미지 생성 키로 사진과 일러스트를 함께 채웁니다. 끄면 추가 비용 없이 SVG로 빠르게 만듭니다.',
  runCli: '연결된 구독 도구로 실행합니다.',
  runByok: '로컬 구독 도구가 없어 등록된 본인 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.',
  runNone: '시안을 만들 AI 도구가 연결되어 있지 않습니다. 구독 방에서 도구를 로그인하거나 본인 API 키를 등록해 주세요.',
  generate: '시안 2개 만들기',
  generating: '시안 2개 만드는 중',
  side: '나란히', bigA: '시안 A 크게', bigB: '시안 B 크게', desktop: '데스크톱', mobile: '모바일',
  pick: '이 시안으로 이어 고치기', undo: '이전 판으로 되돌리기', saveHtml: 'HTML 저장', copyReact: 'React 코드 복사', copyHtml: 'HTML 복사',
  revise: '이대로 고치기', revising: '고치는 중',
  reviseHint: '예: 첫 화면 제목을 더 간결하게 줄이고 예약 단추를 잘 보이게 바꿔 주세요.',
  score: n => `품질 점수 ${n}점`,
  cross: '교차 점검 완료',
  single: '규칙과 단일 모델 점검',
});
export const STUDIO_FORMATS = Object.freeze([
  Object.freeze({ key: 'landing', label: '랜딩 페이지' }),
  Object.freeze({ key: 'webapp', label: '웹 앱과 대시보드' }),
  Object.freeze({ key: 'mobile', label: '모바일 화면' }),
  Object.freeze({ key: 'slides', label: '슬라이드' }),
]);
export const IMAGE_FALLBACK = Object.freeze({
  no_key: '이미지 생성 키가 연결되지 않아 맞춤 SVG로 채웠습니다.',
  budget: '설정한 API 예산 한도에 닿아 맞춤 SVG로 채웠습니다.',
  timeout: '일부 이미지 생성 시간이 초과되어 맞춤 SVG로 채웠습니다.',
  error: '일부 이미지 생성에 실패해 맞춤 SVG로 채웠습니다.',
  partial: '일부 슬롯만 이미지로 생성하고 나머지는 맞춤 SVG로 채웠습니다.',
});

export const CANON_TEXT = Object.freeze({
  title: '솔리오는 이 정보를 보고 점검하고 모읍니다.',
  sub: '여기에 적은 사업 내용과 취향이 브랜드 키트, 참고 디자인, 모은 자료와 AI 직원의 조사에 모두 반영됩니다.',
  importPlan: '심사한 계획서에서 가져오기',
  guide: '빈 항목 초안 채우기',
  strengthen: '부족한 항목 AI로 보강하기',
  rejudge: '이 내용으로 AI 심사 다시 받기',
  revert: '이전 판으로 되돌리기',
  markdown: '마크다운으로 저장',
  save: '저장하기',
  fillEmpty: '기존 입력은 유지하고 빈 칸만 채우기',
  overwrite: '모든 칸 덮어쓰기',
  pct: n => `정보 완성도 ${n}%`,
  missing: n => `채우면 좋아지는 항목 ${n}개`,
  saved: '저장했습니다. 오늘 점검과 모은 자료, AI 직원에 바로 반영됩니다.',
  noInvent: '확인되지 않은 실적이나 숫자는 지어내지 않고 확인 칸으로 비워 둡니다.',
  conflict: '다른 화면에서 내 가게 정보를 먼저 고쳤습니다. 최신 내용을 불러온 뒤 다시 저장해 주세요.',
});
export const CANON_STAGES = Object.freeze([
  Object.freeze({ key: 'idea', label: '아이디어' }),
  Object.freeze({ key: 'early', label: '초기 준비' }),
  Object.freeze({ key: 'operating', label: '운영 중' }),
  Object.freeze({ key: 'growth', label: '확장 단계' }),
]);
/* 네 섹션과 칸. kind: line(한 줄), text(여러 줄), stage(현재 단계 젤리), words(쉼표로 나눈 낱말 목록). max는 설계 2.1절 필드 상한 */
const f = (key, label, kind, max) => Object.freeze({ key, label, kind, max });
export const CANON_SECTIONS = Object.freeze([
  Object.freeze({ key: 'identity', title: '사업 정체성', fields: Object.freeze([
    f('brandName', '브랜드 이름', 'line', 80), f('oneLiner', '한 줄 소개', 'line', 200), f('industry', '업종', 'line', 200), f('stage', '현재 단계', 'stage', 0)]) }),
  Object.freeze({ key: 'essence', title: '사업 본질과 경쟁력', fields: Object.freeze([
    f('problem', '해결하는 문제', 'text', 1000), f('solution', '해법', 'text', 1000), f('products', '상품과 서비스', 'text', 1000),
    f('pricing', '가격 구조', 'text', 1000), f('differentiators', '차별점', 'text', 1000), f('proof', '확인된 근거와 성과', 'text', 1000)]) }),
  Object.freeze({ key: 'audience', title: '목표 고객과 전환', fields: Object.freeze([
    f('targetCustomers', '핵심 고객', 'text', 1000), f('customerPain', '고객의 고민', 'text', 1000), f('conversionGoal', '원하는 행동과 전환 목표', 'text', 1000), f('channels', '주요 유입 통로', 'text', 1000)]) }),
  Object.freeze({ key: 'taste', title: '디자인과 브랜드 취향', fields: Object.freeze([
    f('brandMood', '원하는 분위기', 'text', 1000), f('voiceTone', '말투', 'text', 1000), f('visualKeywords', '핵심 시각 낱말', 'words', 30),
    f('avoidStyle', '피하고 싶은 느낌', 'text', 1000), f('avoidColors', '피할 색', 'text', 1000), f('referenceNotes', '참고 메모', 'text', 1000)]) }),
]);
export const VISUAL_KEYWORDS_MAX = 10;

export const BRAND_TEXT = Object.freeze({
  title: '내 가게 정보로 브랜드 색과 글꼴, 말투를 정합니다.',
  generate: '브랜드 시안 3개 만들기',
  confirm: '이 브랜드로 확정하기',
  importOffice: 'AI 직원의 브랜드 가져오기',
  confirmed: '확정한 브랜드 키트가 외부 도구 연결에 자동으로 반영됩니다.',
});
export const REFS_TEXT = Object.freeze({
  title: '내 사업에 어울리는 참고 디자인을 고릅니다.',
  autoPick: '내 가게에 맞는 참고 자동으로 고르기',
  add: '참고 주소 넣기',
  remove: '빼기',
  recommended: '내 가게에 맞는 추천',
  presets: '기본 디자인 꾸러미',
  trends: '수집한 최신 트렌드',
  own: '직접 넣은 참고 주소',
  trendsEmpty: '수집한 트렌드 보관함이 아직 없습니다. 기본 꾸러미나 직접 넣은 주소로 바로 시안을 만들 수 있습니다.',
  count: (n, max) => `${n} / ${max}`,
});
export const MCP_TEXT = Object.freeze({
  title: '쓰던 AI 도구에서 내 가게 정보를 바로 불러 씁니다.',
  sub: '연결해 두면 터미널이나 편집기에서 작업할 때 내 가게 정보와 브랜드 키트가 담긴 디자인 시안을 바로 받아 볼 수 있습니다.',
  connected: '연결됨', disconnected: '연결 안 됨', nodeMissing: 'Node 설치 필요',
  connect: '연결하기', disconnect: '연결 해제', rotate: '토큰 재발급',
  allowImages: '외부 요청에서도 맞춤 이미지 생성 허용',
  allowImagesDesc: '끄면 외부 도구가 요청할 때 유료 이미지 생성을 자동으로 막고 SVG로 응답합니다.',
  saveSkill: '디자인 스킬 파일 저장', copySkill: '스킬 안내 복사',
  nodeNote: '이 PC에서 Node 실행 파일을 찾지 못했습니다. Node를 설치하거나 아래 디자인 스킬 파일을 저장해 활용해 주세요.',
  logs: '최근 외부 요청 기록',
  logsEmpty: '아직 외부 도구에서 들어온 디자인 요청이 없습니다.',
});
export const MCP_HOSTS = Object.freeze([
  Object.freeze({ id: 'claude_cli', label: 'Claude 터미널' }),
  Object.freeze({ id: 'claude_desktop', label: 'Claude 데스크톱' }),
  Object.freeze({ id: 'codex', label: 'Codex' }),
  Object.freeze({ id: 'cursor', label: 'Cursor' }),
  Object.freeze({ id: 'gemini_cli', label: 'Gemini 터미널' }),
]);
export const MCP_TOOL_LABEL = Object.freeze({
  get_design_context: '내 가게 정보와 브랜드 읽기',
  generate_design: '화면 시안 생성',
  revise_design: '시안 수정',
  check_design_slop: 'AI 티 점검',
  list_recent_designs: '최근 시안 목록 조회',
});
/* 브랜드 팩(6번째 방) 확정 문구표(네온 작성). 한 글자도 바꾸지 않는다 */
export const PACK_TEXT = Object.freeze({
  roomLabel: '브랜드 팩',
  title: '전속 모델과 브랜드 운영 자산을 한곳에서 준비합니다.',
  sub: '사업계획서 정본과 브랜드 키트를 바탕으로 촬영 프리셋, 광고 훅, 안전 보증서, 시그니처 사운드와 QR 앰배서더를 바로 만듭니다.',
  buildAll: '정본으로 전체 채우기',
  buildingAll: '브랜드 팩 채우는 중',
  rebuildModule: '정본 기준으로 다시 채우기',
  polishAi: 'AI로 문구 다듬기',
  polishingAi: 'AI로 다듬는 중',
  saveSettings: '변경 내용 저장',
  saving: '저장하는 중',
  copied: '클립보드에 복사했습니다.',
  savedFile: '파일로 저장했습니다.',
  updated: '변경 내용을 반영했습니다.',
  builtAll: '정본과 브랜드 키트로 브랜드 팩 10종을 채웠습니다.',
  polished: 'AI로 문구를 다듬어 반영했습니다.',
  copy: '복사',
  tabs: Object.freeze([
    Object.freeze({ key: 'presets', label: '원클릭 프리셋' }),
    Object.freeze({ key: 'hooks', label: '첫 3초 훅 팩' }),
    Object.freeze({ key: 'certificate', label: '전속 IP 보증서' }),
    Object.freeze({ key: 'sound', label: '시그니처 사운드' }),
    Object.freeze({ key: 'ambassador', label: 'QR 앰배서더' }),
    Object.freeze({ key: 'goods', label: '실물 굿즈 키트' }),
    Object.freeze({ key: 'stickers', label: 'CS 스티커 12종' }),
    Object.freeze({ key: 'compliance', label: '광고 표시 키트' }),
    Object.freeze({ key: 'localization', label: '다국어 해외몰' }),
    Object.freeze({ key: 'rulebook', label: '운영 룰북' }),
  ]),
  ariaModule: '브랜드 팩 구성 선택',
  ariaPresetCat: '촬영 프리셋 분류 선택',
  ariaHookAspect: '광고 매체 비율 선택',
  ariaGoodsShape: '스티커 칼선 모양 선택',
  ariaStickerSpeech: '스티커 말투 선택',
  ariaComplianceStyle: 'AI 표시 형식 선택',
  ariaLocalLang: '현지화 언어 선택',
  presets: Object.freeze({
    heading: '사내 마케터용 원클릭 촬영 프리셋 팩',
    desc: '전용 LoRA와 실무 가이드북, 상황별 검증 프리셋 30종을 묶어 내부 팀이 바로 새 컷을 뽑을 수 있게 준비합니다.',
    subjectLabel: '전속 모델 또는 마스코트 이름',
    triggerLabel: '전용 LoRA 트리거 낱말',
    weightLabel: '추천 가중치',
    studioUrlLabel: '전용 스튜디오 주소 (선택)',
    cats: Object.freeze([
      Object.freeze({ key: 'all', label: '전체 30종' }),
      Object.freeze({ key: 'detail', label: '상세페이지 10' }),
      Object.freeze({ key: 'season', label: '시즌 화보 10' }),
      Object.freeze({ key: 'sns', label: 'SNS 썸네일 10' }),
    ]),
    guideTitle: '실무 활용 가이드북 요약',
    exportJson: '프리셋 JSON 저장',
    exportGuide: '가이드북 저장',
  }),
  hooks: Object.freeze({
    heading: '광고 효율용 첫 3초 훅 3종 테스트 팩',
    desc: '같은 캠페인에서도 가장 반응이 좋은 오프닝을 고를 수 있게 3가지 훅 대본과 매체별 비율 가이드를 함께 구성합니다.',
    productLabel: '주력 상품과 핵심 포인트',
    goalLabel: '광고 목표와 전환 행동',
    aspects: Object.freeze([
      Object.freeze({ key: '9:16', label: '9:16 릴스 쇼츠' }),
      Object.freeze({ key: '1:1', label: '1:1 피드' }),
      Object.freeze({ key: '16:9', label: '16:9 유튜브 웹' }),
    ]),
    exportMd: '훅 팩 저장',
    copyHook: '대본 복사',
  }),
  certificate: Object.freeze({
    heading: '대표와 법무팀 결재용 전속 IP 안전 보증서',
    desc: '실존 인물 유사도 점검 결과, 타사 미사용 독점 등록 번호, LoRA 고유 지문과 상업 매체 활용 범위를 문서 한 장으로 정리합니다.',
    brandLabel: '고객사 브랜드 이름',
    modelLabel: '전속 모델 또는 마스코트 이름',
    exclusiveIdLabel: '독점 등록 번호',
    hashLabel: '전용 LoRA 고유 지문',
    assetScopeLabel: '제공 자산 범위',
    mediaScopeLabel: '상업 매체 활용 범위',
    similarityLabel: '실존 인물 유사도 사전 점검 통과',
    similarityDesc: '특정 실존 인물과 혼동되지 않도록 사전 유사도 기준을 확인했습니다.',
    exclusiveLabel: '타사 미사용 독점 보관 등록',
    exclusiveDesc: '승인된 모델과 캐릭터 시트를 고객사 전용 보관함에 분리 등록했습니다.',
    previewTitle: '보증서 미리보기',
    exportHtml: '보증서 HTML 저장',
    copySummary: '요약 복사',
  }),
  sound: Object.freeze({
    heading: '브랜드 시그니처 사운드 키트',
    desc: '3초 브랜드 징글, 마스코트 전용 등장음, 제품 질감 폴리 효과음의 설계와 제작 프롬프트를 브랜드 결에 맞춰 정리합니다.',
    moodLabel: '원하는 소리 분위기',
    bpmLabel: '추천 템포 BPM',
    keyLabel: '음정과 화성',
    instrumentsLabel: '주요 악기와 질감',
    previewAudio: '멜로디 미리듣기',
    previewDone: '브라우저 합성음으로 소리 결을 미리 들려드렸습니다.',
    previewUnavailable: '이 환경에서는 미리듣기를 재생할 수 없습니다.',
    exportMd: '사운드 키트 저장',
    copyPrompt: '프롬프트 복사',
  }),
  ambassador: Object.freeze({
    heading: '자사몰과 팝업스토어 대화형 QR 앰배서더',
    desc: '전속 모델이나 마스코트가 고객 질문에 직접 답하는 체험 위젯과 실제 스캔 가능한 QR 코드를 함께 만듭니다.',
    personaLabel: '응대 모델 또는 마스코트 이름',
    roleLabel: '한 줄 역할 소개',
    greetingLabel: '첫 인사말',
    urlLabel: 'QR 연결 주소 (HTTPS)',
    toneLabel: '응대 말투',
    faqTitle: '자주 묻는 질문과 답변',
    faqQuestionLabel: '질문',
    faqAnswerLabel: '답변',
    urlBad: 'https:// 로 시작하는 공개 주소를 입력해 주세요.',
    previewTitle: 'QR 앰배서더 미리보기',
    exportHtml: '위젯 HTML 저장',
    exportQr: 'QR SVG 저장',
    copyGuide: '안내 문구 복사',
  }),
  goods: Object.freeze({
    heading: '인쇄소 바로 납품용 실물 굿즈와 패키지 마스터 키트',
    desc: '컵홀더, 택배 박스, 스티커와 아크릴 키링을 추가 외주 없이 바로 접수할 수 있게 1도 단색 스탬프와 칼선 SVG, 300DPI 사양서를 함께 준비합니다.',
    itemLabel: '인쇄할 캐릭터 또는 마스코트 이름',
    typesLabel: '제작할 실물 품목',
    bleedLabel: '도련 여백 mm',
    inkLabel: '1도 단색 스탬프 색',
    shapes: Object.freeze([
      Object.freeze({ key: 'diecut', label: '캐릭터 윤곽 칼선' }),
      Object.freeze({ key: 'round', label: '원형 스티커' }),
      Object.freeze({ key: 'rounded', label: '둥근 사각' }),
      Object.freeze({ key: 'arch', label: '아치형 라벨' }),
    ]),
    previewTitle: '인쇄용 굿즈 키트 미리보기',
    exportHtml: '굿즈 사양서 HTML 저장',
    exportDiecut: '칼선 SVG 저장',
    exportStamp: '1도 스탬프 SVG 저장',
    copySummary: '인쇄 사양 복사',
  }),
  stickers: Object.freeze({
    heading: '매일 고객 접점에 쓰는 CS와 SNS 전용 브랜드 스티커 12종 팩',
    desc: '카카오톡 채널, 네이버 톡톡, 채널톡 CS 답변과 인스타 스토리에 바로 쓰는 12가지 상황 스티커와 응대 문구를 한 번에 정리합니다.',
    characterLabel: '모델 또는 마스코트 이름',
    channelsLabel: '활용할 고객 접점 채널',
    speeches: Object.freeze([
      Object.freeze({ key: 'friendly', label: '친근한 해요체' }),
      Object.freeze({ key: 'polite', label: '정중한 합니다체' }),
    ]),
    previewTitle: '스티커 12종 시트 미리보기',
    exportHtml: '스티커 시트 HTML 저장',
    exportJson: '스티커 제작팩 JSON 저장',
    copyReply: '응대 문구 복사',
    copyAll: '전체 응대 복사',
  }),
  compliance: Object.freeze({
    heading: '가상인물 광고 표시와 매체별 점검표',
    desc: '가상인물 광고에 바로 쓸 수 있게 화면에 띄우는 표시와 붙여 넣는 문구, 메타, 유튜브, 네이버, 쿠팡 네 매체 점검표를 한 번에 만듭니다.',
    brandLabel: '고객사 브랜드 이름',
    channelsLabel: '광고 집행 매체',
    scopeLabel: 'AI 활용 범위',
    styles: Object.freeze([
      Object.freeze({ key: 'minimal', label: '작은 글자' }),
      Object.freeze({ key: 'standard', label: '기본 이름표' }),
      Object.freeze({ key: 'detailed', label: '큰 이름표' }),
    ]),
    healthLabel: '식품, 화장품, 건강기능식품 점검 항목 추가',
    healthDesc: '효능을 부풀린 표현을 빼고 근거를 확인하며, AI로 만든 의사나 약사가 추천하는 장면을 제외하는 항목을 매체별 점검표에 더합니다.',
    previewTitle: '광고 표시 키트 미리보기',
    exportHtml: '인쇄용 문서 저장',
    exportMd: '문구와 점검표 글 파일 저장',
    copySummary: '문구와 점검표 모두 복사',
  }),
  localization: Object.freeze({
    heading: '해외몰과 수출을 바로 여는 영, 일, 중 다국어 현지화 팩',
    desc: '승인된 전속 모델과 대표 얼굴 그대로 미국 아마존, 일본 큐텐, 중국 샤오홍슈용 원어민 대본과 자막, 해외몰 상세 카피를 함께 구성합니다.',
    brandLabel: '고객사 브랜드 이름',
    productLabel: '해외 주력 상품',
    benefitLabel: '핵심 장점과 근거',
    priceLabel: '현지 가격과 프로모션',
    langs: Object.freeze([
      Object.freeze({ key: 'en', label: '영어 Amazon' }),
      Object.freeze({ key: 'ja', label: '일본어 Qoo10' }),
      Object.freeze({ key: 'zh', label: '중국어 Xiaohongshu' }),
    ]),
    exportMd: '다국어 캠페인 저장',
    exportJson: '다국어 JSON 저장',
    copyLang: '이 언어 대본 복사',
  }),
  rulebook: Object.freeze({
    heading: '외주와 신입 마케터 10초 공유용 브랜드 모델 운영 룰북',
    desc: '허용 각도와 금지 연출, 자막 말투 기준을 한 장으로 정리하고 첫 집행 후 30일 데이터 피드백 무료 튜닝 보장권까지 함께 담습니다.',
    brandLabel: '고객사 브랜드 이름',
    modelLabel: '전속 모델 또는 마스코트 이름',
    allowedLabel: '허용 각도와 표정 기준',
    forbiddenLabel: '금지 연출과 피할 느낌',
    captionLabel: '자막과 말투 기준',
    tuningLabel: '첫 집행 후 30일 데이터 피드백 1회 무료 튜닝 포함',
    tuningDesc: '초기 광고 반응 데이터를 보고 프리셋과 첫 3초 훅 1세트를 무료로 보정해 드리는 보장권을 함께 발행합니다.',
    previewTitle: '브랜드 운영 룰북 미리보기',
    exportHtml: '운영 룰북 HTML 저장',
    exportMd: '룰북 마크다운 저장',
    copySummary: '룰북 요약 복사',
  }),
});
/* 브랜드 팩 새 다섯 모듈의 짧은 칸 이름(문구표에 없는 글). 최종 보고에 그대로 올린다 */
export const PACK_MICRO = Object.freeze({
  locHook: '훅 자막',
  locVoice: '15초 대본',
  locTitle: '해외몰 상품 제목',
  locBullets: '핵심 장점 3가지',
  locCta: '행동 유도 문구',
  locNote: '현지화 포인트',
  screenBadge: '화면에 띄우는 표시',
  captionNotice: '캡션과 설명란 첫 줄',
  detailNotice: '상세페이지 모델 옆 문구',
});

export const BIZPLAN_LINK_TEXT = Object.freeze({ canon: '내 가게 정보 고치기', review: '파일 심사' });

/* ── 문구표에 없는 짧은 글(미지정 마이크로카피). 최종 보고에 그대로 올린다 ── */
export const MICRO = Object.freeze({
  loading: '불러오는 중입니다.',
  unavailable: '이 PC에서는 내 가게를 아직 열 수 없습니다. 앱을 최신으로 바꾼 뒤 다시 열어 주세요.',
  failed: '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  copied: '복사했습니다.',
  savedFile: '파일을 저장했습니다.',
  draftA: '시안 A', draftB: '시안 B',
  reloadLatest: '최신 내용 불러오기',
  proposal: 'AI 제안',
  questions: '확인할 질문',
  applyProposal: '고른 제안 반영',
  close: '닫기',
  allSections: '전체',
  history: '판',
  keywordsHint: '쉼표로 나눠 적습니다',
  option: k => `시안 ${k}`,
  color: '색', slogan: '슬로건', tone: '말투', heading: '제목 글꼴', body: '본문 글꼴',
  contrastAAA: '대비 AAA', contrastAA: '대비 AA', contrastLarge: '큰 글만 AA', contrastLow: '대비 부족',
  refUrl: '참고 주소', refLabel: '이름',
  logAt: '시각', logHost: '도구', logTool: '요청', logFormat: '포맷', logResult: '결과', logMs: '걸린 시간',
  ok: '성공', fail: '실패',
  ariaFormat: '포맷', ariaCompare: '보기', ariaDevice: '기기', ariaMerge: '가져오기 방식', ariaWeak: '심사 약점',
});

/* 본체 오류 코드별 사용자 안내(재시도해도 풀리지 않는 원인은 정직하게 알린다) */
export const FAIL_TEXT = Object.freeze({
  ABOUT_EMPTY: '아직 내 가게 정보가 비어 있어 브랜드 시안을 만들 수 없습니다. 먼저 내 가게 정보에 업종이나 상품, 핵심 고객을 적어 주세요.',
  SECRET_DETECTED: '비밀번호나 API 키, 민감한 정보가 들어 있어 저장하거나 보낼 수 없습니다. 해당 내용을 지운 뒤 다시 시도해 주세요.',
  BUSY: '다른 화면이나 외부 도구에서 이미 시안을 만들고 있습니다. 끝난 뒤 다시 시도해 주세요.',
  WINDOW_LIMIT: '30분 생성 한도(10건)에 닿았습니다. 잠시 뒤 다시 시도해 주세요.',
  DAY_LIMIT: '오늘 생성 한도(40건)에 모두 닿았습니다. 내일 다시 시도해 주세요.',
  RATE_LIMIT: '사용 한도에 닿았습니다. 잠시 뒤 다시 시도해 주세요.',
  LIMIT_EXCEEDED: '사용 한도에 닿았습니다. 잠시 뒤 다시 시도해 주세요.',
  daily_budget: '설정한 API 예산 한도에 닿았습니다. 예산 설정을 확인해 주세요.',
  monthly_budget: '설정한 API 예산 한도에 닿았습니다. 예산 설정을 확인해 주세요.',
  BUDGET_EXCEEDED: '설정한 API 예산 한도에 닿았습니다. 예산 설정을 확인해 주세요.',
  NO_AI: '시안을 만들 AI 도구가 연결되어 있지 않습니다. 구독 방에서 도구를 로그인하거나 본인 API 키를 등록해 주세요.',
  STORAGE_LIMIT: '내 가게 저장 용량 한도(40MB)에 닿았습니다. 오래된 시안을 정리한 뒤 다시 시도해 주세요.',
  TOO_LARGE: '내용이 허용 크기를 넘었습니다. 글이나 항목을 줄인 뒤 다시 시도해 주세요.',
  EMPTY: '내 가게 정보가 비어 있어 진행할 수 없습니다. 항목을 하나 이상 채워 주세요.',
  NO_PLAN: '가져올 사업계획서 심사 기록이 아직 없습니다.',
  NO_OFFICE_KIT: 'AI 직원에 확정된 브랜드 키트가 아직 없습니다.',
  NOT_FOUND: '대상을 찾지 못했습니다. 최신 내용을 불러온 뒤 다시 시도해 주세요.',
  NOT_CONNECTED: '연결된 외부 도구가 없습니다. 먼저 연결하기를 눌러 주세요.',
  DUPLICATE: '이미 등록된 참고 주소입니다.',
  LIMIT: '직접 넣을 수 있는 참고 주소 한도에 닿았습니다.',
  URL_HTTPS: '공개된 안전한 HTTPS 주소만 등록할 수 있습니다.',
  URL_BLOCKED: '공개된 안전한 HTTPS 주소만 등록할 수 있습니다.',
  UNSAFE_URL: '공개된 안전한 HTTPS 주소만 등록할 수 있습니다.',
  URL: '공개된 안전한 HTTPS 주소만 등록할 수 있습니다.',
  CORRUPT: '저장된 파일이 손상되어 읽을 수 없습니다. 복구 후 다시 시도해 주세요.',
  READ_ONLY_CONFIG: '외부 도구 설정 파일이 읽기 전용이라 변경하지 못했습니다.',
  INVALID_CONFIG: '외부 도구 설정 파일 형식이 올바르지 않아 변경하지 못했습니다.',
  INVALID_ENCODING: '외부 도구 설정 파일의 글자 인코딩을 읽지 못했습니다.',
  ACL_FAILED: '설정 파일 권한을 안전하게 잠그지 못해 연결을 중단했습니다.',
  NOT_AVAILABLE: '이 PC에서는 내 가게를 아직 열 수 없습니다. 앱을 최신으로 바꾼 뒤 다시 열어 주세요.',
  STUDIO_CONFLICT: '다른 화면에서 이 시안이 먼저 수정되었습니다. 최신 내용을 불러온 뒤 다시 시도해 주세요.',
});
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const arr = v => (Array.isArray(v) ? v : []);
const finiteNum = v => (v == null || v === '' || typeof v === 'boolean' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/* 화면 글 규칙: 가운뎃점, 줄표, 외부 도구의 옛 이름을 쓰지 않는다. 본체나 AI가 보낸 글에 섞여 와도 지운다 */
export const cleanUi = s => str(s).replace(/Claude\s*Code/gi, 'AI').replace(/\s*[\u00B7\u2014]\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
const pct = v => { const n = finiteNum(v); return n != null ? Math.max(0, Math.min(100, Math.round(n <= 1 && n > 0 && !Number.isInteger(n) ? n * 100 : n))) : 0; };

/* ── 디자인 스튜디오 ── */
/* 실행 경로 안내: 로컬 구독 CLI(cli), 본인 API 키(byok), 미연결(none). 판이 없으면 미연결로 정직하게 말한다 */
export function runtimeNote(runtime) {
  const r = isObj(runtime) ? runtime : {};
  const mode = r.available === false ? 'none' : r.mode === 'cli' || r.mode === 'byok' ? r.mode : 'none';
  return { mode, text: mode === 'cli' ? STUDIO_TEXT.runCli : mode === 'byok' ? STUDIO_TEXT.runByok : STUDIO_TEXT.runNone, ready: mode !== 'none' };
}
/* 스튜디오 머리의 정본 띠 */
export function canonBand(summary) {
  const s = isObj(summary) ? summary : {};
  const ready = s.ready === true;
  const n = pct(s.completeness);
  return ready
    ? { ready: true, label: STUDIO_TEXT.canonOn, pct: n, pctText: STUDIO_TEXT.canonPct(n), action: STUDIO_TEXT.canonTune, brandName: cleanUi(s.brandName) }
    : { ready: false, label: STUDIO_TEXT.canonEmpty, pct: n, pctText: '', action: STUDIO_TEXT.canonWrite, brandName: '' };
}
export const formatOf = key => (STUDIO_FORMATS.some(x => x.key === key) ? key : 'landing');
/* 슬롭 점검 배지: 본체 실제 꼴({ score, judge: { ok, crossVendor }, badge })과 단순 꼴 모두 읽는다. AI 심판이 없으면 모델 점검 문구를 달지 않는다 */
export function slopBadge(draft) {
  const d = isObj(draft) ? draft : {};
  const s = isObj(d.slop) ? d.slop : isObj(d.quality) ? d.quality : {};
  const num = finiteNum(s.score ?? d.slopScore ?? d.score);
  if (num == null) return null;
  const score = Math.max(0, Math.min(100, Math.round(num)));
  const judgeObj = isObj(s.judge) ? s.judge : isObj(d.judge) ? d.judge : null;
  const rawMode = typeof s.mode === 'string' ? s.mode : typeof s.judge === 'string' ? s.judge : typeof d.judge === 'string' ? d.judge : null;
  const badgeText = typeof s.badge === 'string' ? s.badge : '';
  let cross = false, mode = '';
  if (judgeObj) {
    if (judgeObj.ok === true) {
      cross = judgeObj.crossVendor === true;
      mode = cross ? STUDIO_TEXT.cross : STUDIO_TEXT.single;
    }
  } else if (badgeText === STUDIO_TEXT.cross || badgeText === STUDIO_TEXT.single) {
    cross = badgeText === STUDIO_TEXT.cross;
    mode = badgeText;
  } else if (rawMode != null || s.cross === true) {
    cross = rawMode === 'cross' || s.cross === true;
    mode = cross ? STUDIO_TEXT.cross : STUDIO_TEXT.single;
  } else if (s.judge === undefined && d.judge === undefined && s.badge === undefined) {
    mode = STUDIO_TEXT.single;
  }
  return { score, text: STUDIO_TEXT.score(score), cross, mode };
}
/* 이미지 폴백 사유 안내(사유 다섯 가지만, 'none'이나 모르는 사유는 말하지 않는다) */
export function imageNotice(images) {
  const im = isObj(images) ? images : null;
  if (!im || im.requested !== true) return '';
  const reason = str(im.reason);
  return Object.prototype.hasOwnProperty.call(IMAGE_FALLBACK, reason) ? IMAGE_FALLBACK[reason] : '';
}
const htmlOf = x => (isObj(x) ? str(x.html ?? x.markup ?? '') : '');
/* 지금 묶음의 두 시안. 골라 고치는 시안은 최신 판의 HTML을 보인다 */
export function studioDrafts(studio) {
  const st = isObj(studio) ? studio : {};
  const run = isObj(st.activeRun) ? st.activeRun : null;
  if (!run) return [];
  const rev = isObj(st.activeRevision) ? st.activeRevision : null;
  const revMatchesRun = rev && (!rev.runId || !run.id || str(rev.runId) === str(run.id));
  const selected = str(run.selectedDraftId ?? run.selected ?? (revMatchesRun ? rev.draftId : ''));
  return arr(run.drafts).filter(isObj).slice(0, 2).map((d, i) => {
    const id = str(d.id ?? d.draftId) || (i ? 'B' : 'A');
    const mine = !!selected && selected === id;
    const useRev = mine && revMatchesRun && htmlOf(rev);
    return {
      id, runId: str(run.id), label: i ? MICRO.draftB : MICRO.draftA, letter: i ? 'b' : 'a',
      html: useRev ? htmlOf(rev) : htmlOf(d),
      revisionId: useRev ? str(rev.id) : str(d.revisionId ?? d.id),
      selected: mine,
      badge: useRev ? (slopBadge(rev) ?? slopBadge(d)) : slopBadge(d),
      imageNote: imageNotice(useRev && rev.images ? rev.images : d.images),
    };
  });
}
/* 되돌릴 수 있는 이전 판: 지금 판보다 앞선 판 가운데 가장 가까운 것 */
export function previousRevision(studio) {
  const st = isObj(studio) ? studio : {};
  const rev = isObj(st.activeRevision) ? st.activeRevision : null;
  const runId = str(rev?.runId ?? st.activeRun?.id ?? '');
  const list = arr(st.revisions).filter(x => isObj(x) && str(x.id) && x.pruned !== true);
  if (!rev || !list.length) return null;
  const sameDraft = list.filter(x => (!rev.draftId || !x.draftId || x.draftId === rev.draftId) && (!runId || !x.runId || str(x.runId) === runId));
  const revAt = finiteNum(rev.at);
  if (revAt != null) {
    const older = sameDraft.filter(x => x.id !== rev.id && finiteNum(x.at) != null && Number(x.at) < revAt).sort((a, b) => Number(b.at) - Number(a.at));
    if (older.length) return older[0];
  }
  const at = sameDraft.findIndex(x => x.id === rev.id);
  if (at > 0) return sameDraft[at - 1];
  return null;
}
export const STUDIO_UI = Object.freeze({ format: 'landing', brief: '', slopCheck: true, includeImages: false, compare: 'side', device: 'desktop', revise: '' });
export function studioScene(snapshot, ui = STUDIO_UI) {
  const sn = isObj(snapshot) ? snapshot : {};
  const st = isObj(sn.studio) ? sn.studio : {};
  const u = { ...STUDIO_UI, ...(isObj(ui) ? ui : {}) };
  const run = runtimeNote(sn.runtime);
  const drafts = studioDrafts(st);
  const prev = previousRevision(st);
  const busyKind = typeof u.busyKind === 'string' && u.busyKind ? u.busyKind : (st.running === true ? (str(st.progress?.kind) || 'generate') : null);
  const running = st.running === true || u.busy === true || !!busyKind;
  const generating = busyKind === 'generate';
  const revising = busyKind === 'revise';
  const compare = ['side', 'a', 'b'].includes(u.compare) ? u.compare : 'side';
  const compareOn = drafts.length > 1 ? compare : compare === 'b' ? 'a' : compare;
  return {
    title: STUDIO_TEXT.title,
    band: canonBand(sn.canonSummary),
    formats: STUDIO_FORMATS.map(x => ({ key: x.key, label: x.label, on: x.key === formatOf(u.format) })),
    brief: { label: STUDIO_TEXT.briefLabel, hint: STUDIO_TEXT.briefHint, value: str(u.brief).slice(0, 2000) },
    toggles: [
      { key: 'slopCheck', name: STUDIO_TEXT.slopName, desc: STUDIO_TEXT.slopDesc, on: u.slopCheck !== false },
      { key: 'includeImages', name: STUDIO_TEXT.imageName, desc: STUDIO_TEXT.imageDesc, on: u.includeImages === true },
    ],
    runtime: run,
    main: { label: generating ? STUDIO_TEXT.generating : STUDIO_TEXT.generate, busy: running, disabled: running || !run.ready },
    progress: running ? cleanUi(st.progress?.label ?? st.progress?.stage ?? '') : '',
    error: cleanUi(st.lastError?.message ?? (typeof st.lastError === 'string' ? st.lastError : '')),
    drafts,
    hasDrafts: drafts.length > 0,
    compare: drafts.length ? [
      { key: 'side', label: STUDIO_TEXT.side, on: compareOn === 'side' },
      { key: 'a', label: STUDIO_TEXT.bigA, on: compareOn === 'a' },
      ...(drafts.length > 1 ? [{ key: 'b', label: STUDIO_TEXT.bigB, on: compareOn === 'b' }] : []),
    ] : [],
    compareOn,
    devices: [{ key: 'desktop', label: STUDIO_TEXT.desktop, on: u.device !== 'mobile' }, { key: 'mobile', label: STUDIO_TEXT.mobile, on: u.device === 'mobile' }],
    device: u.device === 'mobile' ? 'mobile' : 'desktop',
    selected: drafts.find(d => d.selected) || null,
    revise: { hint: STUDIO_TEXT.reviseHint, value: str(u.revise).slice(0, 2000), label: revising ? STUDIO_TEXT.revising : STUDIO_TEXT.revise, busy: revising, disabled: running || !run.ready },
    undo: prev ? { label: STUDIO_TEXT.undo, revisionId: str(prev.id) } : null,
  };
}
/* 시안 만들기 요청의 꼴(solioDesign.generate) */
export function generateRequest(snapshot, ui = STUDIO_UI) {
  const u = { ...STUDIO_UI, ...(isObj(ui) ? ui : {}) };
  const pref = str(snapshot?.runtime?.preferredProvider);
  return { format: formatOf(u.format), brief: str(u.brief).trim().slice(0, 2000), useCanon: true, useBrand: true, useRefs: true,
    slopCheck: u.slopCheck !== false, includeImages: u.includeImages === true, provider: ['auto', 'claude', 'codex', 'byok'].includes(pref) ? pref : 'auto' };
}

/* ── 사업계획서 정본 ── */
export function emptyCanon() {
  return {
    v: 1, version: 0,
    identity: { brandName: '', oneLiner: '', industry: '', stage: 'idea' },
    essence: { problem: '', solution: '', products: '', pricing: '', differentiators: '', proof: '' },
    audience: { targetCustomers: '', customerPain: '', conversionGoal: '', channels: '' },
    taste: { brandMood: '', voiceTone: '', visualKeywords: [], avoidStyle: '', avoidColors: '', referenceNotes: '' },
    competitors: [],
  };
}
const FIELD_INDEX = new Map(CANON_SECTIONS.flatMap(s => s.fields.map(x => [x.key, { section: s.key, field: x }])));
export const canonFieldPaths = () => [...FIELD_INDEX.entries()].map(([k, v]) => `${v.section}.${k}`);
/* 본체 판의 정본을 화면이 고칠 꼴로(모르는 키는 그대로 두어 저장 때 잃지 않는다) */
export function normalizeCanon(raw) {
  const base = emptyCanon();
  const c = isObj(raw) ? raw : {};
  const out = { ...c, v: 1, version: Number.isSafeInteger(c.version) ? c.version : 0 };
  for (const s of CANON_SECTIONS) {
    const src = isObj(c[s.key]) ? c[s.key] : {};
    out[s.key] = { ...src };
    for (const x of s.fields) {
      if (x.kind === 'words') out[s.key][x.key] = keywordList(src[x.key]);
      else if (x.kind === 'stage') out[s.key][x.key] = CANON_STAGES.some(st => st.key === src[x.key]) ? src[x.key] : base[s.key][x.key];
      else out[s.key][x.key] = str(src[x.key]).slice(0, x.max);
    }
  }
  out.competitors = arr(c.competitors).filter(isObj).slice(0, 8);
  return out;
}
export function keywordList(v) {
  const list = Array.isArray(v) ? v.map(str) : str(v).split(/[,，、\n;]/);
  const seen = new Set(), out = [];
  for (const w of list) { const t = w.trim().slice(0, 30); if (t && !seen.has(t)) { seen.add(t); out.push(t); } }
  return out.slice(0, VISUAL_KEYWORDS_MAX);
}
/* 칸 하나를 고친 새 정본(원본은 그대로). path는 'essence.problem' 꼴이나 'problem' 낱말 */
export function setCanonField(draft, path, value) {
  const key = String(path || '').split('.').pop();
  const hit = FIELD_INDEX.get(key);
  const cur = normalizeCanon(draft);
  if (!hit) return cur;
  const { section, field } = hit;
  const next = { ...cur, [section]: { ...cur[section] } };
  if (field.kind === 'words') next[section][key] = keywordList(value);
  else if (field.kind === 'stage') next[section][key] = CANON_STAGES.some(s => s.key === value) ? value : cur[section][key];
  else next[section][key] = str(value).slice(0, field.max);
  return next;
}
export function canonFieldValue(draft, path) {
  const key = String(path || '').split('.').pop();
  const hit = FIELD_INDEX.get(key);
  if (!hit) return '';
  const v = normalizeCanon(draft)[hit.section][key];
  return Array.isArray(v) ? v.join(', ') : v;
}
const comparable = c => { const n = normalizeCanon(c); return JSON.stringify(CANON_SECTIONS.map(s => s.fields.map(x => n[s.key][x.key]))); };
export const canonDirty = (base, draft) => comparable(base) !== comparable(draft);
/* 채울 항목 열쇠 목록('brandName' 꼴). 본체는 'identity.brandName'이나 { field } 꼴로 보낼 수 있다 */
export function missingKeys(readiness) {
  const out = [];
  for (const m of arr(readiness?.missingFields)) {
    const raw = typeof m === 'string' ? m : isObj(m) ? str(m.field ?? m.key ?? m.path) : '';
    const key = raw.split('.').pop();
    if (FIELD_INDEX.has(key) && !out.includes(key)) out.push(key);
  }
  return out;
}
/* 정본 완성도 게이지(본체 computeCanonReadiness와 같은 배점과 판정) */
const CANON_WEIGHTS = Object.freeze({
  identity: { brandName: 7, oneLiner: 8, industry: 6, stage: 4 },
  essence: { problem: 6, solution: 6, products: 6, pricing: 4, differentiators: 5, proof: 3 },
  audience: { targetCustomers: 8, customerPain: 6, conversionGoal: 6, channels: 5 },
  taste: { brandMood: 5, voiceTone: 4, visualKeywords: 4, avoidStyle: 3, avoidColors: 2, referenceNotes: 2 },
});
const canonPlain = v => (Array.isArray(v) ? v.join(' ') : str(v)).replaceAll('[확인 필요]', '').trim();
function draftReadiness(draft) {
  const d = normalizeCanon(draft);
  const missingFields = [];
  let total = 0;
  for (const s of CANON_SECTIONS) {
    const weights = CANON_WEIGHTS[s.key] || {};
    for (const x of s.fields) {
      const val = d[s.key][x.key];
      let ok = false;
      if (x.kind === 'stage') ok = CANON_STAGES.some(st => st.key === val);
      else if (x.kind === 'words') ok = Array.isArray(val) && val.some(w => canonPlain(w));
      else { const len = [...canonPlain(val)].length; ok = x.key === 'brandName' ? len >= 1 : len >= 4; }
      if (ok) total += weights[x.key] || 0;
      else missingFields.push({ section: s.key, field: x.key, label: x.label });
    }
  }
  return { score: Math.max(0, Math.min(100, Math.round(total))), missingFields };
}
export function readinessView(readiness) {
  const r = isObj(readiness) ? readiness : {};
  const score = pct(r.score ?? r.percent);
  const missing = missingKeys(r);
  const n = arr(r.missingFields).length;
  return { score, pctText: CANON_TEXT.pct(score), missing, missingCount: n, missingText: n > 0 ? CANON_TEXT.missing(n) : '' };
}
/* 심사 약점(△, ✕) 안내 줄 */
export function weakList(weak) {
  return arr(weak).filter(isObj).map(w => ({ label: cleanUi(w.label), mark: w.mark === '✕' || w.mark === 'x' ? 'x' : 't', why: cleanUi(w.why) })).filter(w => w.label).slice(0, 8);
}
/* AI 초안과 보강 제안을 { key, path, label, value } 줄로. 배열({ field, value })이나 객체({ 'essence.problem': '…' }) 꼴 모두 받는다 */
export function normalizeSuggestions(raw) {
  const rows = [];
  const push = (path, value, why = '') => {
    const key = String(path || '').split('.').pop();
    const hit = FIELD_INDEX.get(key);
    if (!hit) return;
    const isWords = hit.field.kind === 'words';
    const v = isWords ? keywordList(value).join(', ') : (Array.isArray(value) ? keywordList(value).join(', ') : str(value));
    if (!v.trim() || rows.some(r => r.key === key)) return;
    rows.push({ key, path: `${hit.section}.${key}`, section: hit.section, label: hit.field.label, value: isWords ? v : v.slice(0, hit.field.max || 300), why: cleanUi(why) });
  };
  if (Array.isArray(raw)) {
    for (const s of raw) if (isObj(s)) push(s.path ?? (s.section && s.field ? `${s.section}.${s.field}` : s.field ?? s.key), s.value ?? s.text ?? s.suggestion ?? s.proposed, s.why ?? s.reason);
  } else if (isObj(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (isObj(v) && !Array.isArray(v) && !FIELD_INDEX.has(k)) {
        for (const [k2, v2] of Object.entries(v)) push(`${k}.${k2}`, isObj(v2) ? v2.value ?? v2.text ?? v2.suggestion ?? v2.proposed : v2, isObj(v2) ? v2.why ?? v2.reason : '');
      } else {
        push(k, isObj(v) ? v.value ?? v.text ?? v.suggestion ?? v.proposed : v, isObj(v) ? v.why ?? v.reason : '');
      }
    }
  }
  return rows;
}
export const normalizeQuestions = raw => arr(raw).map(q => cleanUi(isObj(q) ? q.text ?? q.question : q)).filter(Boolean).slice(0, 6);
/* 고른 제안을 초안에 넣은 새 정본 */
export function applySuggestions(draft, rows, accepted = null) {
  let next = normalizeCanon(draft);
  for (const r of arr(rows)) {
    if (accepted && !(accepted instanceof Set ? accepted.has(r.key) : arr(accepted).includes(r.key))) continue;
    next = setCanonField(next, r.key, r.value);
  }
  return next;
}
export const STRENGTHEN_SECTIONS = Object.freeze([{ key: 'all', label: MICRO.allSections }, ...CANON_SECTIONS.map(s => ({ key: s.key, label: s.title }))]);
export function historyRows(history) {
  return arr(history).filter(x => isObj(x) && str(x.id)).slice(0, 20).map(x => ({ id: str(x.id), version: Number.isSafeInteger(x.version) ? x.version : null, at: Number(x.at) || 0, kind: str(x.sourceKind) }));
}
export const CANON_UI = Object.freeze({ mode: 'fill-empty', strengthen: 'all', proposal: null, conflict: false, notice: '', historyOpen: false });
export function canonScene(snapshot, draft, ui = CANON_UI) {
  const sn = isObj(snapshot) ? snapshot : {};
  const u = { ...CANON_UI, ...(isObj(ui) ? ui : {}) };
  const base = normalizeCanon(sn.canon);
  const d = normalizeCanon(draft ?? sn.canon);
  const dirty = canonDirty(base, d);
  const ready = readinessView(dirty ? draftReadiness(d) : sn.readiness);
  const missing = new Set(ready.missing);
  const busy = sn.running === true || u.busy === true;
  const sections = CANON_SECTIONS.map(s => ({
    key: s.key, title: s.title,
    fields: s.fields.map(x => ({ key: x.key, path: `${s.key}.${x.key}`, label: x.label, kind: x.kind, max: x.max, missing: missing.has(x.key),
      value: x.kind === 'words' ? d[s.key][x.key].join(', ') : d[s.key][x.key],
      ...(x.kind === 'stage' ? { options: CANON_STAGES.map(o => ({ key: o.key, label: o.label, on: d[s.key][x.key] === o.key })) } : {}),
      ...(x.kind === 'words' ? { hint: MICRO.keywordsHint } : {}) })),
  }));
  const history = historyRows(sn.history);
  const p = isObj(u.proposal) ? u.proposal : null;
  return {
    title: CANON_TEXT.title, sub: CANON_TEXT.sub,
    readiness: ready,
    weak: weakList(sn.weakCriteria),
    actions: {
      importPlan: { label: CANON_TEXT.importPlan, disabled: busy || sn.bizplanAvailable === false },
      modes: [{ key: 'fill-empty', label: CANON_TEXT.fillEmpty, on: u.mode !== 'overwrite' }, { key: 'overwrite', label: CANON_TEXT.overwrite, on: u.mode === 'overwrite' }],
      guide: { label: CANON_TEXT.guide, disabled: busy },
      strengthen: { label: CANON_TEXT.strengthen, disabled: busy, sections: STRENGTHEN_SECTIONS.map(s => ({ ...s, on: s.key === (STRENGTHEN_SECTIONS.some(x => x.key === u.strengthen) ? u.strengthen : 'all') })) },
      rejudge: { label: CANON_TEXT.rejudge, disabled: busy || (base.version < 1 && !dirty) },
      revert: { label: CANON_TEXT.revert, disabled: busy || history.length === 0, open: u.historyOpen === true },
      markdown: { label: CANON_TEXT.markdown, disabled: busy || (base.version < 1 && !dirty) },
      save: { label: CANON_TEXT.save, disabled: busy || !dirty, main: true },
    },
    history,
    sections,
    dirty,
    version: base.version,
    conflict: u.conflict === true ? { text: CANON_TEXT.conflict, action: MICRO.reloadLatest } : null,
    notice: cleanUi(u.notice),
    error: cleanUi(sn.lastError?.message ?? (typeof sn.lastError === 'string' ? sn.lastError : '')),
    proposal: p ? {
      title: MICRO.proposal, kind: p.kind === 'strengthen' ? 'strengthen' : 'guide',
      summary: cleanUi(p.summary),
      rows: arr(p.rows).map(r => ({ ...r, on: !(p.off instanceof Set ? p.off.has(r.key) : arr(p.off).includes(r.key)) })),
      questions: arr(p.questions), questionsTitle: MICRO.questions,
      note: CANON_TEXT.noInvent, apply: MICRO.applyProposal, close: MICRO.close,
    } : null,
  };
}

/* ── 브랜드 키트 ── */
/* WCAG 2.1 상대 휘도와 대비 */
function luminance(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str(hex).trim());
  if (!m) return null;
  let h = m[1]; if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const ch = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  if (la == null || lb == null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}
export function contrastGrade(ratio) {
  const r = finiteNum(ratio);
  if (r == null || r <= 0) return null;
  if (r >= 7) return { key: 'AAA', text: MICRO.contrastAAA, ok: true };
  if (r >= 4.5) return { key: 'AA', text: MICRO.contrastAA, ok: true };
  if (r >= 3) return { key: 'AA-large', text: MICRO.contrastLarge, ok: false };
  return { key: 'fail', text: MICRO.contrastLow, ok: false };
}
export const isHex = v => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(str(v).trim());
/* 3자리 HEX(#ABC)는 본체와 preload가 요구하는 6자리(#AABBCC)로 편다 */
export function expandHex(v) {
  const s = str(v).trim();
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`.toUpperCase();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : '';
}
const singleLine = (v, max) => str(v).replace(/[\r\n]+/g, ' ').slice(0, max);
function paletteOf(o) {
  const p = o?.palette;
  const list = Array.isArray(p) ? p : isObj(p) ? Object.entries(p).map(([role, hex]) => ({ role, hex })) : [];
  return list.map(x => (typeof x === 'string' ? { role: '', hex: x } : isObj(x) ? { role: cleanUi(x.role ?? x.name ?? x.label), hex: str(x.hex ?? x.color ?? x.value).trim() } : null))
    .filter(x => x && isHex(x.hex)).slice(0, 6);
}
/* 시안 하나의 글자색과 바탕색(대비를 잴 짝). 본체가 contrast를 주면 그 값을 쓴다 */
function pairOf(palette) {
  const role = r => palette.find(x => /^(bg|background|바탕|base|surface)/i.test(x.role))?.hex;
  const ink = palette.find(x => /^(ink|text|글자|fg|foreground)/i.test(x.role))?.hex;
  return [ink || palette[0]?.hex || null, role() || palette[palette.length - 1]?.hex || null];
}
export function brandOption(o, edits = null) {
  const base = isObj(o) ? o : {};
  const e = isObj(edits) ? edits : {};
  let palette = paletteOf(base);
  if (isObj(e.colors)) palette = palette.map((c, i) => (isHex(e.colors[i]) ? { ...c, hex: e.colors[i].trim() } : c));
  const [fg, bg] = pairOf(palette);
  const given = finiteNum(base.contrast?.inkOnSurface?.ratio ?? base.contrast?.ratio ?? base.contrastRatio);
  const ratio = isObj(e.colors) || given == null || given < 1 ? contrastRatio(fg, bg) : given;
  const fonts = isObj(base.fonts) ? base.fonts : isObj(base.typography) ? base.typography : {};
  return {
    id: str(base.id ?? base.optionId),
    name: cleanUi(base.name ?? base.title),
    palette,
    fonts: { heading: cleanUi(fonts.heading ?? fonts.title), body: cleanUi(fonts.body ?? fonts.text) },
    slogan: e.slogan != null ? singleLine(e.slogan, 100) : cleanUi(base.slogan ?? base.tagline).slice(0, 100),
    tone: e.tone != null ? singleLine(e.tone, 200) : cleanUi(base.tone ?? base.voice).slice(0, 200),
    ratio, grade: contrastGrade(ratio),
  };
}
export const BRAND_UI = Object.freeze({ option: null, edits: null });
export function brandScene(snapshot, ui = BRAND_UI) {
  const b = isObj(snapshot?.brand) ? snapshot.brand : {};
  const u = { ...BRAND_UI, ...(isObj(ui) ? ui : {}) };
  const run = isObj(b.latestRun) ? b.latestRun : null;
  const raw = run ? arr(run.options ?? run.drafts).filter(isObj).slice(0, 3) : [];
  const letters = ['A', 'B', 'C'];
  const pick = raw.some((o, i) => (str(o.id ?? o.optionId) || letters[i]) === u.option) ? u.option : null;
  const options = raw.map((o, i) => {
    const id = str(o.id ?? o.optionId) || letters[i];
    const opt = brandOption({ ...o, id }, pick === id ? u.edits : null);
    return { ...opt, letter: letters[i], label: MICRO.option(letters[i]), on: pick === id };
  });
  const kit = isObj(b.kit) ? brandOption(b.kit) : null;
  const running = b.running === true || u.busy === true;
  const band = canonBand(snapshot?.canonSummary);
  const sug = isObj(b.suggested) ? b.suggested : null;
  const needsCanon = !band.ready && !(str(sug?.work).trim() || str(sug?.target).trim());
  return {
    title: BRAND_TEXT.title,
    band,
    needsCanon,
    options,
    kit: kit && kit.palette.length ? { ...kit, note: BRAND_TEXT.confirmed } : null,
    readId: run ? str(run.readId ?? run.id) : '',
    generate: { label: BRAND_TEXT.generate, main: options.length === 0, disabled: running },
    confirm: options.length ? { label: BRAND_TEXT.confirm, main: true, disabled: running || !pick } : null,
    importOffice: b.hasOfficeBrand === true ? { label: BRAND_TEXT.importOffice, disabled: running } : null,
    running,
    error: cleanUi(b.lastError?.message ?? (typeof b.lastError === 'string' ? b.lastError : '')),
    editLabels: { color: MICRO.color, slogan: MICRO.slogan, tone: MICRO.tone, heading: MICRO.heading, body: MICRO.body },
  };
}
/* 확정 요청의 꼴(solioDesign.brandConfirm). 다듬은 값이 있을 때만 custom을 보낸다 */
export function brandConfirmRequest(scene, ui = BRAND_UI) {
  const opt = arr(scene?.options).find(o => o.on);
  if (!opt) return null;
  const e = isObj(ui?.edits) ? ui.edits : null;
  const ROLE_SET = new Set(['primary', 'secondary', 'accent', 'surface', 'ink']);
  let custom = null;
  if (e) {
    const mapRole = r => {
      const k = String(r || '').trim().toLowerCase();
      if (['bg', 'background', 'base', '바탕'].includes(k)) return 'surface';
      if (['text', 'fg', 'foreground', '글자'].includes(k)) return 'ink';
      return k;
    };
    const pal = isObj(e.colors)
      ? Object.fromEntries(opt.palette.map(p => [mapRole(p.role), expandHex(p.hex)]).filter(([r, hex]) => ROLE_SET.has(r) && !!hex))
      : {};
    custom = {
      ...(Object.keys(pal).length ? { palette: pal } : {}),
      ...(e.slogan != null ? { tagline: opt.slogan } : {}),
      ...(e.tone != null ? { voice: opt.tone } : {}),
    };
    if (!Object.keys(custom).length) custom = null;
  }
  return { readId: scene.readId, optionId: opt.id, custom };
}

/* ── 참고 디자인 ── */
function refItem(x, selected) {
  if (!isObj(x)) return null;
  const id = str(x.id ?? x.packId ?? x.url);
  if (!id) return null;
  const tags = arr(x.tags).map(cleanUi).filter(Boolean).slice(0, 4);
  const sc = finiteNum(x.score);
  return { id, packId: str(x.packId ?? x.id), label: cleanUi(x.label ?? x.name ?? x.title) || cleanUi(x.host) || id,
    note: cleanUi(x.why ?? x.reason ?? x.note ?? x.desc ?? x.summary), tags, url: str(x.url), on: selected.includes(id),
    score: sc == null ? null : Math.round(sc) };
}
export function refsScene(snapshot, ui = {}) {
  const r = isObj(snapshot?.refs) ? snapshot.refs : {};
  const selected = arr(r.selected).map(str).filter(Boolean);
  const max = Number.isSafeInteger(r.maxSelected) && r.maxSelected > 0 ? r.maxSelected : 4;
  const maxOwn = Number.isSafeInteger(r.maxOwn) && r.maxOwn > 0 ? r.maxOwn : 10;
  const list = v => arr(v).map(x => refItem(x, selected)).filter(Boolean);
  const own = list(r.own);
  const busy = r.running === true || ui?.busy === true;
  return {
    title: REFS_TEXT.title,
    count: { n: selected.length, max, text: REFS_TEXT.count(selected.length, max) },
    autoPick: { label: REFS_TEXT.autoPick, main: true, disabled: busy },
    sections: [
      { key: 'recommended', title: REFS_TEXT.recommended, items: list(r.recommended) },
      { key: 'presets', title: REFS_TEXT.presets, items: list(r.presets), preset: true },
      { key: 'trends', title: REFS_TEXT.trends, items: list(r.trends), empty: REFS_TEXT.trendsEmpty },
    ],
    own: { title: REFS_TEXT.own, items: own, add: REFS_TEXT.add, remove: REFS_TEXT.remove, full: own.length >= maxOwn, urlLabel: MICRO.refUrl, nameLabel: MICRO.refLabel },
    full: selected.length >= max,
    error: cleanUi(r.lastError?.message ?? (typeof r.lastError === 'string' ? r.lastError : '')),
  };
}
/* 고른 참고 켜고 끄기: 최대 수를 넘기지 않는다 */
export function toggleRef(selected, id, max = 4) {
  const cur = [...new Set(arr(selected).map(str).filter(Boolean))];
  if (!id) return cur;
  if (cur.includes(id)) return cur.filter(x => x !== id);
  return cur.length >= max ? cur : [...cur, id];
}
/* 직접 넣는 참고 주소는 공개 HTTPS만(검사는 본체가 다시 한다) */
export function refUrlOk(url) {
  const s = str(url).trim();
  if (!s || s.length > 512) return false;
  try { const u = new URL(s); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; } catch { return false; }
}

/* ── 외부 도구 연결 ── */
export function hostStatus(h) {
  const s = isObj(h) ? (h.status === 'connected' || h.status === 'node_missing' ? h.status : h.connected === true ? 'connected' : 'disconnected') : 'disconnected';
  return { key: s, text: s === 'connected' ? MCP_TEXT.connected : s === 'node_missing' ? MCP_TEXT.nodeMissing : MCP_TEXT.disconnected };
}
export function mcpScene(snapshot, ui = {}) {
  const m = isObj(snapshot?.mcp) ? snapshot.mcp : {};
  const byId = new Map(arr(m.hosts).filter(isObj).map(h => [str(h.id), h]));
  const nodeFound = snapshot?.runtime?.nodeFound !== false;
  const busy = ui?.busy === true;
  const hosts = MCP_HOSTS.map(def => {
    const raw = byId.get(def.id) || null;
    const st = !nodeFound && hostStatus(raw).key !== 'connected' ? { key: 'node_missing', text: MCP_TEXT.nodeMissing } : hostStatus(raw);
    return { id: def.id, label: def.label, file: cleanUi(raw?.fileLabel), status: st.key, statusText: st.text, lastAt: Number(raw?.lastDeliveryAt) || 0,
      actions: st.key === 'connected' ? [{ act: 'mcp-disconnect', label: MCP_TEXT.disconnect, disabled: busy }, { act: 'mcp-rotate', label: MCP_TEXT.rotate, disabled: busy }]
        : st.key === 'node_missing' ? [] : [{ act: 'mcp-connect', label: MCP_TEXT.connect, disabled: busy }] };
  });
  const nodeMissing = !nodeFound || hosts.some(h => h.status === 'node_missing');
  const hostLabel = id => MCP_HOSTS.find(x => x.id === id)?.label || cleanUi(id);
  const formatLabel = k => STUDIO_FORMATS.find(x => x.key === k)?.label || cleanUi(k);
  const toolLabel = id => (Object.prototype.hasOwnProperty.call(MCP_TOOL_LABEL, id) ? MCP_TOOL_LABEL[id] : cleanUi(id));
  const logs = arr(m.recentLogs).filter(isObj).slice(0, 50).map(l => {
    const ms = finiteNum(l.ms);
    return {
      at: Number(l.at) || 0, host: hostLabel(str(l.hostId)), tool: toolLabel(str(l.tool)), format: l.format ? formatLabel(str(l.format)) : '',
      ok: l.ok === true, result: l.ok === true ? MICRO.ok : MICRO.fail, ms: ms == null ? null : Math.max(0, Math.round(ms)),
    };
  });
  return {
    title: MCP_TEXT.title, sub: MCP_TEXT.sub,
    hosts,
    nodeNote: nodeMissing ? MCP_TEXT.nodeNote : '',
    allowImages: { label: MCP_TEXT.allowImages, desc: MCP_TEXT.allowImagesDesc, on: m.allowMcpImages === true, disabled: busy },
    skill: { save: MCP_TEXT.saveSkill, copy: MCP_TEXT.copySkill, disabled: busy },
    logs: { title: MCP_TEXT.logs, empty: MCP_TEXT.logsEmpty, rows: logs,
      head: [MICRO.logAt, MICRO.logHost, MICRO.logTool, MICRO.logFormat, MICRO.logResult, MICRO.logMs] },
    notice: cleanUi(ui?.notice),
  };
}

/* ── 방 고르기와 판 상태 ── */
export const designRoomOf = key => (DESIGN_ROOMS.includes(key) ? key : 'design-studio');
/* 판 상태: 다리가 없으면 unavailable, 읽는 중이면 loading, 읽기가 끝났는데 판이 없으면 error */
export function bridgeState({ api = null, snap = null, loading = false } = {}) {
  if (!api) return 'unavailable';
  if (!snap) return loading ? 'loading' : 'error';
  return snap.ok === false ? 'error' : 'ready';
}
/* 본체 답의 실패 글. 저장 창을 닫은 것(CANCELLED)은 실패로 말하지 않고, 다시 시도해도 풀리지 않는 원인은 분명히 알린다 */
export function failText(res, { context = 'canon' } = {}) {
  if (!res || res.ok !== false) return '';
  if (res.code === 'CANCELLED' || res.code === 'CANCELED') return '';
  if (res.code === 'VERSION_CONFLICT') return context === 'canon' ? CANON_TEXT.conflict : FAIL_TEXT.STUDIO_CONFLICT;
  if (typeof res.code === 'string' && Object.prototype.hasOwnProperty.call(FAIL_TEXT, res.code)) return FAIL_TEXT[res.code];
  return MICRO.failed;
}

/* ── 브랜드 팩 ── */
export const PACK_MODULE_KEYS = Object.freeze(PACK_TEXT.tabs.map(t => t.key));
export const PACK_UI = Object.freeze({ tab: 'presets', presetCat: 'all', edits: null });
const PACK_AI_MODULES = Object.freeze(['hooks', 'sound', 'ambassador', 'localization']);
const pf = (key, label, kind, max, extra = {}) => Object.freeze({ key, label, kind, max, ...extra });
const HEX6 = /^#[0-9a-fA-F]{6}$/;
/* 모듈마다 고칠 수 있는 칸. kind: line(한 줄), text(여러 줄), url(공개 HTTPS), number(정수), hex(#RRGGBB 색) */
export const PACK_FIELDS = Object.freeze({
  presets: Object.freeze([
    pf('subjectName', PACK_TEXT.presets.subjectLabel, 'line', 80),
    pf('loraTrigger', PACK_TEXT.presets.triggerLabel, 'line', 40, { pattern: /^[A-Za-z0-9_-]{2,40}$/ }),
    pf('loraWeight', PACK_TEXT.presets.weightLabel, 'line', 4, { check: v => { const n = Number(v); return /^\d(?:\.\d{1,2})?$/.test(v) && n >= 0.5 && n <= 1; } }),
    pf('studioUrl', PACK_TEXT.presets.studioUrlLabel, 'url', 512, { optional: true }),
  ]),
  hooks: Object.freeze([
    pf('productFocus', PACK_TEXT.hooks.productLabel, 'line', 160),
    pf('campaignGoal', PACK_TEXT.hooks.goalLabel, 'line', 160),
  ]),
  certificate: Object.freeze([
    pf('brandName', PACK_TEXT.certificate.brandLabel, 'line', 80),
    pf('modelName', PACK_TEXT.certificate.modelLabel, 'line', 80),
    pf('exclusiveId', PACK_TEXT.certificate.exclusiveIdLabel, 'line', 40, { pattern: /^[A-Za-z0-9][A-Za-z0-9-]{3,39}$/ }),
    pf('loraHash', PACK_TEXT.certificate.hashLabel, 'line', 64, { optional: true, pattern: /^[0-9a-fA-F]{64}$/ }),
    pf('assetScope', PACK_TEXT.certificate.assetScopeLabel, 'text', 240),
    pf('mediaScope', PACK_TEXT.certificate.mediaScopeLabel, 'text', 240),
  ]),
  sound: Object.freeze([
    pf('soundMood', PACK_TEXT.sound.moodLabel, 'line', 100),
    pf('tempoBpm', PACK_TEXT.sound.bpmLabel, 'number', 3, { min: 60, max: 180 }),
    pf('keySignature', PACK_TEXT.sound.keyLabel, 'line', 40),
    pf('instruments', PACK_TEXT.sound.instrumentsLabel, 'line', 160),
  ]),
  ambassador: Object.freeze([
    pf('personaName', PACK_TEXT.ambassador.personaLabel, 'line', 80),
    pf('roleLine', PACK_TEXT.ambassador.roleLabel, 'line', 120),
    pf('greeting', PACK_TEXT.ambassador.greetingLabel, 'text', 240),
    pf('targetUrl', PACK_TEXT.ambassador.urlLabel, 'url', 512),
    pf('voiceTone', PACK_TEXT.ambassador.toneLabel, 'line', 120),
  ]),
  goods: Object.freeze([
    pf('itemName', PACK_TEXT.goods.itemLabel, 'line', 80),
    pf('productTypes', PACK_TEXT.goods.typesLabel, 'line', 160),
    pf('bleedMm', PACK_TEXT.goods.bleedLabel, 'number', 1, { min: 2, max: 5 }),
    pf('stampInk', PACK_TEXT.goods.inkLabel, 'hex', 7, { pattern: HEX6 }),
  ]),
  stickers: Object.freeze([
    pf('characterName', PACK_TEXT.stickers.characterLabel, 'line', 80),
    pf('channels', PACK_TEXT.stickers.channelsLabel, 'line', 160),
  ]),
  compliance: Object.freeze([
    pf('brandName', PACK_TEXT.compliance.brandLabel, 'line', 80),
    pf('adChannels', PACK_TEXT.compliance.channelsLabel, 'line', 160),
    pf('aiUsageScope', PACK_TEXT.compliance.scopeLabel, 'line', 160),
  ]),
  localization: Object.freeze([
    pf('brandName', PACK_TEXT.localization.brandLabel, 'line', 80),
    pf('heroProduct', PACK_TEXT.localization.productLabel, 'line', 160),
    pf('pricePoint', PACK_TEXT.localization.priceLabel, 'line', 120),
    pf('keyBenefit', PACK_TEXT.localization.benefitLabel, 'text', 200),
  ]),
  rulebook: Object.freeze([
    pf('brandName', PACK_TEXT.rulebook.brandLabel, 'line', 80),
    pf('modelName', PACK_TEXT.rulebook.modelLabel, 'line', 80),
    pf('allowedAngles', PACK_TEXT.rulebook.allowedLabel, 'text', 240),
    pf('forbiddenLook', PACK_TEXT.rulebook.forbiddenLabel, 'text', 240),
    pf('captionRule', PACK_TEXT.rulebook.captionLabel, 'text', 240),
  ]),
});
const PACK_SWITCHES = Object.freeze([
  Object.freeze({ key: 'similarityChecked', label: PACK_TEXT.certificate.similarityLabel, desc: PACK_TEXT.certificate.similarityDesc }),
  Object.freeze({ key: 'exclusiveLocked', label: PACK_TEXT.certificate.exclusiveLabel, desc: PACK_TEXT.certificate.exclusiveDesc }),
]);
/* 모듈별 켜고 끄는 스위치 */
const PACK_SWITCHES_OF = Object.freeze({
  certificate: PACK_SWITCHES,
  compliance: Object.freeze([Object.freeze({ key: 'hasHealthClaim', label: PACK_TEXT.compliance.healthLabel, desc: PACK_TEXT.compliance.healthDesc })]),
  rulebook: Object.freeze([Object.freeze({ key: 'tuningIncluded', label: PACK_TEXT.rulebook.tuningLabel, desc: PACK_TEXT.rulebook.tuningDesc })]),
});
/* 모듈별 하나만 고르는 젤리 탭(훅 비율은 따로 둔다) */
const PACK_CHOICES = Object.freeze({
  goods: Object.freeze({ key: 'stickerShape', aria: PACK_TEXT.ariaGoodsShape, items: PACK_TEXT.goods.shapes }),
  stickers: Object.freeze({ key: 'speechStyle', aria: PACK_TEXT.ariaStickerSpeech, items: PACK_TEXT.stickers.speeches }),
  compliance: Object.freeze({ key: 'disclosureStyle', aria: PACK_TEXT.ariaComplianceStyle, items: PACK_TEXT.compliance.styles }),
  localization: Object.freeze({ key: 'activeLang', aria: PACK_TEXT.ariaLocalLang, items: PACK_TEXT.localization.langs }),
});
/* 미리보기 틀(sandbox iframe)을 쓰는 모듈 */
const PACK_PREVIEW = Object.freeze(['certificate', 'ambassador', 'goods', 'stickers', 'compliance', 'rulebook']);
export const packModuleOf = key => (PACK_MODULE_KEYS.includes(key) ? key : 'presets');
export const packChoiceOf = mod => PACK_CHOICES[packModuleOf(mod)] || null;
/* 공개 HTTPS 주소인지(본체가 다시 엄격히 본다) */
export function packUrlOk(url) {
  const v = str(url).trim();
  if (!/^https:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(v) || /[\s<>"'`\\]/.test(v) || v.length > 512) return false;
  const host = v.slice(8).split(/[/?#]/)[0].toLowerCase();
  return !host.includes('@') && !/^(?:localhost|127\.|10\.|192\.168\.|0\.0\.0\.0)/.test(host);
}
const packInputs = snap => (isObj(snap?.pack?.inputs) ? snap.pack.inputs : {});
function packFaqs(snap, ui) {
  const edit = ui?.edits?.ambassador?.faqs;
  const list = Array.isArray(edit) ? edit : arr(packInputs(snap).ambassador?.faqs);
  return list.slice(0, 5).map(f => ({ q: str(f?.q), a: str(f?.a) }));
}
/* 지금 칸 값: 고치는 중이면 고친 값, 아니면 저장된 값 */
export function packValue(snap, ui, mod, key) {
  const e = ui?.edits?.[mod];
  if (isObj(e) && Object.prototype.hasOwnProperty.call(e, key)) return e[key];
  const v = packInputs(snap)[mod]?.[key];
  return v == null ? '' : v;
}
function fieldOk(f, raw) {
  const v = str(raw).trim();
  if (!v) return !!f.optional;
  if ([...v].length > f.max) return false;
  if (f.kind === 'url') return packUrlOk(v);
  if (f.kind === 'number') { const n = Number(v); return /^\d{1,3}$/.test(v) && n >= f.min && n <= f.max; }
  if (f.pattern && !f.pattern.test(v)) return false;
  if (f.check && !f.check(v)) return false;
  return true;
}
/* 모듈 하나에서 바뀐 칸만 모은 저장 요청. 바뀐 것이 없거나 틀린 칸이 있으면 null */
export function packUpdateRequest(snap, ui = PACK_UI, mod = ui?.tab) {
  const m = packModuleOf(mod);
  const e = ui?.edits?.[m];
  if (!isObj(e)) return null;
  const saved = packInputs(snap)[m] || {};
  const patch = {};
  for (const f of PACK_FIELDS[m]) {
    if (!Object.prototype.hasOwnProperty.call(e, f.key)) continue;
    if (!fieldOk(f, e[f.key])) return null;
    const v = str(e[f.key]).trim();
    const next = f.kind === 'number' ? Number(v) : f.kind === 'hex' ? v.toUpperCase() : v;
    if (String(next) !== String(saved[f.key] ?? '')) patch[f.key] = next;
  }
  if (m === 'hooks' && Object.prototype.hasOwnProperty.call(e, 'aspect') && PACK_TEXT.hooks.aspects.some(a => a.key === e.aspect) && e.aspect !== saved.aspect) patch.aspect = e.aspect;
  const ch = PACK_CHOICES[m];
  if (ch && Object.prototype.hasOwnProperty.call(e, ch.key) && ch.items.some(it => it.key === e[ch.key]) && e[ch.key] !== saved[ch.key]) patch[ch.key] = e[ch.key];
  for (const sw of PACK_SWITCHES_OF[m] || []) if (typeof e[sw.key] === 'boolean' && e[sw.key] !== saved[sw.key]) patch[sw.key] = e[sw.key];
  if (m === 'ambassador' && Array.isArray(e.faqs)) {
    const list = e.faqs.map(f => ({ q: str(f?.q).replace(/[\r\n]+/g, ' ').trim().slice(0, 120), a: str(f?.a).trim().slice(0, 320) }));
    if (!list.length || list.length > 5 || list.some(f => !f.q || !f.a)) return null;
    if (JSON.stringify(list) !== JSON.stringify(arr(saved.faqs).map(f => ({ q: str(f?.q), a: str(f?.a) })))) patch.faqs = list;
  }
  return Object.keys(patch).length ? { module: m, patch } : null;
}
const packExports = list => list.map(([label, format]) => ({ label, format }));
function presetsPart(pk, ui) {
  const T = PACK_TEXT.presets;
  const cat = T.cats.some(c => c.key === ui.presetCat) ? ui.presetCat : 'all';
  const items = arr(pk?.presets?.items).filter(x => cat === 'all' || x?.cat === cat).map(x => ({
    no: str(x.no), cat: str(x.cat), catLabel: cleanUi(x.catLabel), title: cleanUi(x.title), ratio: str(x.ratio),
    light: cleanUi(x.light), framing: cleanUi(x.framing), scene: cleanUi(x.scene), prompt: cleanUi(x.prompt), negative: cleanUi(x.negative) }));
  return { heading: T.heading, desc: T.desc, cats: T.cats.map(c => ({ ...c, on: c.key === cat })), cat, items,
    guideTitle: T.guideTitle, steps: arr(pk?.presets?.guidebook?.steps).map(cleanUi).filter(Boolean),
    exports: packExports([[T.exportJson, 'presets-json'], [T.exportGuide, 'presets-md']]) };
}
function hooksPart(pk, ui, snap) {
  const T = PACK_TEXT.hooks;
  const saved = str(pk?.hooks?.aspect) || '9:16';
  const aspect = str(packValue(snap, ui, 'hooks', 'aspect')) || saved;
  const g = isObj(pk?.hooks?.aspectGuides?.[aspect]) ? pk.hooks.aspectGuides[aspect] : {};
  const items = arr(pk?.hooks?.items).map(x => ({ key: str(x.key), type: cleanUi(x.type),
    beats: arr(x.beats).map(b => ({ t: str(b?.t), label: cleanUi(b?.label), text: cleanUi(b?.text) })),
    caption: cleanUi(x.caption), narration: cleanUi(x.narration), camera: cleanUi(x.camera), script: str(x.script).split('\n').map(cleanUi).join('\n') }));
  return { heading: T.heading, desc: T.desc, aspects: T.aspects.map(a => ({ ...a, on: a.key === aspect })), aspect,
    guide: { label: cleanUi(g.label), safe: cleanUi(g.safe), caption: cleanUi(g.caption) }, items, copyLabel: T.copyHook,
    exports: packExports([[T.exportMd, 'hooks-md']]) };
}
function certificatePart(pk, ui, snap) {
  const T = PACK_TEXT.certificate;
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, html: str(pk?.certificate?.html), summary: str(pk?.certificate?.summary),
    switches: PACK_SWITCHES.map(sw => ({ ...sw, on: packValue(snap, ui, 'certificate', sw.key) === true })),
    copyLabel: T.copySummary, exports: packExports([[T.exportHtml, 'certificate-html']]) };
}
function soundPart(pk) {
  const T = PACK_TEXT.sound;
  const tracks = arr(pk?.sound?.tracks).map(t => ({ key: str(t.key), title: cleanUi(t.title), seconds: finiteNum(t.seconds), usage: cleanUi(t.usage), design: cleanUi(t.design),
    instruments: cleanUi(t.instruments), prompt: cleanUi(t.prompt),
    preview: isObj(t.preview) ? { kind: str(t.preview.kind), notes: arr(t.preview.notes).map(finiteNum).filter(n => n != null && n > 20 && n < 5000).slice(0, 6), beatMs: finiteNum(t.preview.beatMs) || 500 } : null }));
  return { heading: T.heading, desc: T.desc, tracks, previewLabel: T.previewAudio, copyLabel: T.copyPrompt, exports: packExports([[T.exportMd, 'sound-md']]) };
}
function ambassadorPart(pk, ui, snap) {
  const T = PACK_TEXT.ambassador;
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, faqTitle: T.faqTitle, qLabel: T.faqQuestionLabel, aLabel: T.faqAnswerLabel,
    faqs: packFaqs(snap, ui), html: str(pk?.ambassador?.html), qrSvg: str(pk?.ambassador?.qrSvg), guide: str(pk?.ambassador?.guide),
    copyLabel: T.copyGuide, exports: packExports([[T.exportHtml, 'ambassador-html'], [T.exportQr, 'ambassador-qr-svg']]) };
}
/* 젤리 탭 하나: 고치는 중이면 고친 값, 아니면 저장된 값에 불을 켠다 */
function choicePart(snap, ui, mod) {
  const ch = PACK_CHOICES[mod];
  if (!ch) return null;
  const cur = str(packValue(snap, ui, mod, ch.key));
  const on = ch.items.some(it => it.key === cur) ? cur : ch.items[0].key;
  return { key: ch.key, aria: ch.aria, value: on, items: ch.items.map(it => ({ ...it, on: it.key === on })) };
}
function goodsPart(pk, ui, snap) {
  const T = PACK_TEXT.goods;
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, html: str(pk?.goods?.html), summary: str(pk?.goods?.summary), choice: choicePart(snap, ui, 'goods'),
    copyLabel: T.copySummary, exports: packExports([[T.exportHtml, 'goods-html'], [T.exportDiecut, 'goods-diecut-svg'], [T.exportStamp, 'goods-stamp-svg']]) };
}
function stickersPart(pk, ui, snap) {
  const T = PACK_TEXT.stickers;
  const items = arr(pk?.stickers?.items).slice(0, 12).map(x => ({ no: str(x?.no), situation: cleanUi(x?.situation), badgeText: cleanUi(x?.badgeText), replyText: cleanUi(x?.replyText) }));
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, html: str(pk?.stickers?.html), items, choice: choicePart(snap, ui, 'stickers'),
    copyLabel: T.copyReply, copyAllLabel: T.copyAll, exports: packExports([[T.exportHtml, 'stickers-html'], [T.exportJson, 'stickers-json']]) };
}
function compliancePart(pk, ui, snap) {
  const T = PACK_TEXT.compliance;
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, html: str(pk?.compliance?.html), choice: choicePart(snap, ui, 'compliance'),
    lines: ['screenBadge', 'captionNotice', 'detailNotice'].map(key => ({ key, label: PACK_MICRO[key], text: cleanUi(pk?.compliance?.[key]), note: key === 'screenBadge' ? cleanUi(pk?.compliance?.screenPlace) : '' })),
    copyLabel: T.copySummary, exports: packExports([[T.exportHtml, 'compliance-html'], [T.exportMd, 'compliance-md']]) };
}
function localizationPart(pk, ui, snap) {
  const T = PACK_TEXT.localization;
  const choice = choicePart(snap, ui, 'localization');
  const langs = arr(pk?.localization?.langs);
  const x = langs.find(l => l?.code === choice.value) || null;
  // 순서: 훅 자막, 15초 대본, 해외몰 상품 제목, 핵심 장점 3가지, 행동 유도 문구, 현지화 포인트
  const lang = x ? { code: str(x.code), label: cleanUi(x.label), market: cleanUi(x.market), rows: [
    { key: 'hook', label: PACK_MICRO.locHook, text: cleanUi(x.hookSubtitle) },
    { key: 'voice', label: PACK_MICRO.locVoice, text: cleanUi(x.voiceScript) },
    { key: 'title', label: PACK_MICRO.locTitle, text: cleanUi(x.storeTitle) },
    { key: 'bullets', label: PACK_MICRO.locBullets, items: arr(x.bullets).slice(0, 3).map(cleanUi).filter(Boolean) },
    { key: 'cta', label: PACK_MICRO.locCta, text: cleanUi(x.cta) },
    { key: 'note', label: PACK_MICRO.locNote, text: cleanUi(x.culturalNote) },
  ] } : null;
  return { heading: T.heading, desc: T.desc, choice, lang, copyLabel: T.copyLang,
    exports: packExports([[T.exportMd, 'localization-md'], [T.exportJson, 'localization-json']]) };
}
function rulebookPart(pk) {
  const T = PACK_TEXT.rulebook;
  return { heading: T.heading, desc: T.desc, previewTitle: T.previewTitle, html: str(pk?.rulebook?.html), summary: str(pk?.rulebook?.summary),
    copyLabel: T.copySummary, exports: packExports([[T.exportHtml, 'rulebook-html'], [T.exportMd, 'rulebook-md']]) };
}
/* 브랜드 팩 장면. ui: { tab, presetCat, edits, busy, busyKind('build' | 'rebuild' | 'save' | 'polish' | 'other'), notice } */
export function packScene(snapshot, ui = PACK_UI) {
  const u = { ...PACK_UI, ...(isObj(ui) ? ui : {}) };
  const tab = packModuleOf(u.tab);
  const raw = snapshot?.pack;
  const failed = isObj(raw) && raw.ok === false;
  const pk = isObj(raw) && !failed ? raw : null;
  const busy = u.busy === true;
  const saved = pk?.saved === true;
  const fields = PACK_FIELDS[tab].map(f => {
    const value = str(packValue(snapshot, u, tab, f.key));
    const placeholder = tab === 'certificate' && f.key === 'loraHash' && !value ? str(pk?.certificate?.loraHash) : '';
    return { ...f, value, placeholder, invalid: !!pk && !fieldOk(f, value) };
  });
  const req = pk ? packUpdateRequest(snapshot, u, tab) : null;
  const invalid = fields.some(f => f.invalid) || (tab === 'ambassador' && !!pk && packFaqs(snapshot, u).some(f => !f.q.trim() || !f.a.trim()));
  const dirty = !!req || (isObj(u.edits?.[tab]) && invalid);
  const urlBad = fields.some(f => f.kind === 'url' && f.invalid) ? PACK_TEXT.ambassador.urlBad : '';
  const kind = busy ? u.busyKind : null;
  const mainLabel = dirty || saved
    ? (kind === 'save' ? PACK_TEXT.saving : PACK_TEXT.saveSettings)
    : (kind === 'build' ? PACK_TEXT.buildingAll : PACK_TEXT.buildAll);
  const main = { label: mainLabel, act: dirty || saved ? 'pack-save' : 'pack-build-all', disabled: busy || failed || (dirty || saved ? !req || invalid : false), busy };
  const PARTS = { presets: () => presetsPart(pk, u), hooks: () => hooksPart(pk, u, snapshot), certificate: () => certificatePart(pk, u, snapshot), sound: () => soundPart(pk),
    ambassador: () => ambassadorPart(pk, u, snapshot), goods: () => goodsPart(pk, u, snapshot), stickers: () => stickersPart(pk, u, snapshot),
    compliance: () => compliancePart(pk, u, snapshot), localization: () => localizationPart(pk, u, snapshot), rulebook: () => rulebookPart(pk) };
  const part = !pk ? null : PARTS[tab]();
  const switches = !part ? [] : tab === 'certificate' ? part.switches
    : (PACK_SWITCHES_OF[tab] || []).map(sw => ({ ...sw, on: packValue(snapshot, u, tab, sw.key) === true }));
  return {
    title: PACK_TEXT.title, sub: PACK_TEXT.sub, band: canonBand(snapshot?.canonSummary ?? snapshot?.canon),
    tabs: PACK_TEXT.tabs.map(t => ({ ...t, on: t.key === tab })), tab, ready: !!pk, saved, busy, dirty, invalid, urlBad,
    error: failed ? failText(raw, { context: 'design' }) : '', notice: cleanUi(u.notice),
    main,
    buildAll: main.act === 'pack-build-all' ? null : { label: kind === 'build' ? PACK_TEXT.buildingAll : PACK_TEXT.buildAll, disabled: busy || failed },
    rebuild: pk ? { label: kind === 'rebuild' ? PACK_TEXT.buildingAll : PACK_TEXT.rebuildModule, disabled: busy } : null,
    polish: pk && PACK_AI_MODULES.includes(tab) ? { label: kind === 'polish' ? PACK_TEXT.polishingAi : PACK_TEXT.polishAi, disabled: busy || dirty, polished: pk?.polished?.[tab] === true } : null,
    fields, switches,
    preview: !!part && PACK_PREVIEW.includes(tab) && !!part.html,
    part,
  };
}

/* 이 모듈의 모든 화면 글(시험이 금지 글자를 훑는다) */
export function allDesignStrings() {
  const out = [];
  const walk = v => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') { try { const r = v(7, 4); if (typeof r === 'string') out.push(r); } catch { /* 글이 아니다 */ } }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) Object.values(v).forEach(walk);
  };
  walk([DESIGN_ROOM_LABEL, DESIGN_AXIS_LABEL, DESIGN_FAN_DESC, STUDIO_TEXT, STUDIO_FORMATS, IMAGE_FALLBACK, CANON_TEXT, CANON_STAGES, CANON_SECTIONS, BRAND_TEXT, REFS_TEXT, PACK_TEXT, PACK_MICRO, MCP_TEXT, MCP_HOSTS, MCP_TOOL_LABEL, BIZPLAN_LINK_TEXT, MICRO, FAIL_TEXT]);
  return out;
}
