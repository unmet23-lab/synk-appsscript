'use strict';
/**
 * 워크플로우, GitHub 자산, 허깅페이스 및 로컬 AI 모델에 대한
 * 쉬운 한국어 역할 설명과 초보자 / 1인 기업가 활용 가이드를 제공하는 정적 사전.
 * 화면 표시용 문자열에는 가운뎃점과 줄표를 쓰지 않는다.
 */

const STAGES = Object.freeze([
  {
    id: 'collect',
    order: 1,
    name: '바깥 정보 수집',
    shortName: '수집',
    role: '유튜브, 틱톡, 릴스, X, 공모전, 디자인 사이트, 오픈소스에서 검증된 소재와 영감을 모읍니다.',
    beginnerTip: 'AI에게 맨땅에서 아이디어를 짜달라고 하면 뻔한 결과만 나옵니다. 먼저 시장에서 이미 검증된 사례를 자동으로 모으는 단계입니다.',
  },
  {
    id: 'build',
    order: 2,
    name: 'AI 기획과 제작',
    shortName: '제작',
    role: '수집한 소재를 바탕으로 영상 콘티, 다국어 판본, 블로그 글, 코드 초안을 자동으로 만듭니다.',
    beginnerTip: '수집 결과가 쌓여 있으면 AI가 무엇을 만들지 고민하는 시간이 크게 줄어듭니다.',
  },
  {
    id: 'verify',
    order: 3,
    name: '품질 검수와 안전 관문',
    shortName: '검수',
    role: '만든 결과물이 싸구려처럼 보이지 않는지, 개인정보나 비용 사고는 없는지 다른 AI 모델과 기계 검사가 거릅니다.',
    beginnerTip: '코드를 짠 AI가 자기 코드를 칭찬하며 통과시키는 일을 막기 위해 반드시 다른 회사 모델과 기계 테스트로 교차 검사합니다.',
  },
  {
    id: 'publish',
    order: 4,
    name: '자동 발행과 배포',
    shortName: '발행',
    role: '검수를 통과한 영상, 글, 웹앱, 서버 코드를 정해진 시간에 맞춰 자동으로 올립니다.',
    beginnerTip: '검수 관문을 통과한 것만 자동으로 나가게 묶어 두면 사람이 매번 확인 버튼을 누르지 않아도 안전합니다.',
  },
  {
    id: 'ops',
    order: 5,
    name: '원격 지시와 실시간 감시',
    shortName: '감시',
    role: '텔레그램 메신저로 일을 시키고, 오류가 나거나 고객 문의가 들어오면 즉시 원인 진단과 알림을 보냅니다.',
    beginnerTip: '알림이 너무 자주 오면 피곤해서 무시하게 됩니다. 급하지 않은 소식은 아침 한 통으로 묶어서 받는 편이 좋습니다.',
  },
  {
    id: 'backup',
    order: 6,
    name: '백업과 저장공간 관리',
    shortName: '백업',
    role: '코드, 대화 기록, 원본 영상, 인증 열쇠를 암호화해 클라우드에 이중 보관하고 디스크 용량을 지킵니다.',
    beginnerTip: '노트북을 잃어버리거나 고장 나도 30분 안에 작업 환경을 되살릴 수 있게 해주는 보험 단계입니다.',
  },
  {
    id: 'rsi',
    order: 7,
    name: '스스로 고치는 자가개선',
    shortName: '자가개선',
    role: '지침 문서가 너무 길어지지 않았는지, 불필요한 검사는 없는지 매일 숫자로 재고 스스로 정리합니다.',
    beginnerTip: '규칙이 계속 쌓이기만 하면 AI가 느려지고 헷갈립니다. 덜어내고 검증하는 루프가 있어야 시스템이 늙지 않습니다.',
  },
]);

const ACTORS = Object.freeze({
  hermes: {
    id: 'hermes',
    name: '헤르메스',
    subtitle: '텔레그램 원격 지휘관',
    roleSummary: '밖에서 휴대폰 텔레그램으로 PC에 작업을 시키고, 5분마다 시스템 이상을 감시해 아침 요약 한 통으로 보고합니다.',
    beginnerTip: '1인 기업가가 책상 앞에 앉아 있지 않아도 AI 팀을 지휘할 수 있게 해주는 리모컨 역할을 합니다.',
  },
  gpt: {
    id: 'gpt',
    name: 'GPT / Codex',
    subtitle: '백엔드 구현 및 교차 검수',
    roleSummary: '서버 코드 작성, 다른 모델이 짠 코드와 영상의 깐깐한 검수, 이미지 생성, 공모전과 사례집 정리를 맡습니다.',
    beginnerTip: 'Claude가 만든 결과물을 객관적인 제3자 눈으로 한 번 더 걸러주는 역할을 맡기면 실수가 절반 이하로 줄어듭니다.',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    subtitle: '메인 개발 및 콘텐츠 총괄',
    roleSummary: '대규모 콘텐츠 제작, 다국어 판본 생성, 예약 발행, 8가지 자동 훅, 무료 API 크레딧 무인 복구 작업을 수행합니다.',
    beginnerTip: '긴 문맥을 읽고 정교한 글이나 프론트엔드를 만드는 데 강해 메인 제작자와 최종 검수자로 활용합니다.',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini / 카본',
    subtitle: '심층 웹 조사 및 미학 맹검',
    roleSummary: '외부 웹 딥리서치, 디자인과 영상의 미학 맹검, 오픈소스 탐색, Antigravity 메인 작업과 서버 조사를 담당합니다.',
    beginnerTip: '방대한 웹 자료를 훑어 요약하거나, 이미지와 화면을 사람 눈처럼 평가하는 데 최적화되어 있습니다.',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    subtitle: 'X 실시간 반응 및 공고 보충',
    roleSummary: 'X(구 트위터)의 실시간 트렌드와 경쟁 계정 반응을 읽고, 클라우드 봇으로 정부 지원사업과 공고를 보충 조사합니다.',
    beginnerTip: 'X 실시간 여론은 다른 검색 엔진으로 잘 잡히지 않으므로 Grok에게 전담시키는 것이 효율적입니다.',
  },
  windows: {
    id: 'windows',
    name: 'Windows PC 예약',
    subtitle: '로컬 무인 스케줄러',
    roleSummary: 'AI 없이 빠르게 도는 백업, 디스크 정리, 성과 수집, 예약큐 등록, 5분 단위 운영 사본 동기화를 책임집니다.',
    beginnerTip: '단순 반복 조회나 파일 복사는 AI를 부르지 않고 일반 스크립트와 Windows 작업 스케줄러로 돌리면 비용이 0원입니다.',
  },
  server: {
    id: 'server',
    name: '회사 / 일꾼 서버',
    subtitle: '클라우드 상시 가동 노드',
    roleSummary: '24시간 돌아가는 회사 워크스페이스 타이머, 메일 알림, 클라우드 백업, 그리고 테스트 전용 스팟 서버를 운영합니다.',
    beginnerTip: '손님이 들어오는 서비스 알림과 DB 백업은 내 노트북이 꺼져 있어도 멈추지 않게 클라우드 서버에 둡니다.',
  },
  github_ci: {
    id: 'github_ci',
    name: 'GitHub Actions',
    subtitle: '코드 푸시 자동 시험대',
    roleSummary: '코드를 올릴 때마다 문법, 보안, Windows와 Linux 호환성, 백업 복원까지 자동으로 시험합니다.',
    beginnerTip: '내 컴퓨터에서만 돌아가는 코드가 아니라 깨끗한 새 환경에서도 안전하게 돌아가는지 매번 확인해 줍니다.',
  },
  gates: {
    id: 'gates',
    name: '품질 / 안전 관문',
    subtitle: '사고 예방 자동 차단기',
    roleSummary: '개인정보 유출 방지, 빌드 크기 검사, 영상 자막과 음량 체크, 교차 검수 증명을 코드로 강제합니다.',
    beginnerTip: 'AI에게 말로 주의하라고 하는 것보다 코드로 된 관문 하나를 세워 두는 것이 실수를 막는 데 10배 더 확실합니다.',
  },
  rsi: {
    id: 'rsi',
    name: 'RSI 자가개선',
    subtitle: '시스템 건강 측정 및 다이어트',
    roleSummary: 'AI 비용 없이 지침 문서 비만도, 슬롭 재발률, 관문 효율을 매일 측정하고 주 2회 무인 정리와 7일 롤백을 수행합니다.',
    beginnerTip: '자동화 시스템이 커질수록 규칙이 엉키기 쉽습니다. 이 계기판이 시스템 자체의 건강검진을 대신 해줍니다.',
  },
  collection: {
    id: 'collection',
    name: '통합 수집 파이프라인',
    subtitle: '시장과 기술 레퍼런스 수혈',
    roleSummary: '공모전, 디자인 사이트, 허깅페이스와 GitHub 인기 도구를 정해진 주기로 모아 워크스페이스에 공급합니다.',
    beginnerTip: '좋은 참고 자료를 꾸준히 모아두면 AI가 촌스러운 기본 템플릿 대신 트렌드에 맞는 결과물을 만들어 냅니다.',
  },
});

const WORKFLOW_EXPLANATIONS = Object.freeze({
  'synk-three-flows': {
    stage: 'ops',
    shortRole: '텔레그램 감시와 아침 요약 묶음 발송',
    whyNeeded: '백업, 게이트웨이, 서버, SNS 상태를 5분마다 AI 없이 점검해 문제가 생겼을 때만 아침 9시에 한 통으로 알려줍니다.',
    founderTip: '알림 피로를 줄이기 위해 5분마다 확인하되 보고는 하루 한 통으로 묶는 구조가 핵심입니다.',
  },
  'SYNK 알림 해결': {
    stage: 'ops',
    shortRole: '멈춘 백업 복구 및 장애 원인 AI 진단',
    whyNeeded: '감시가 잡은 문제를 먼저 AI 없이 재시도해보고, 안 풀리면 Claude가 원인만 짚어 아침 보고서에 붙여 줍니다.',
    founderTip: 'AI에게 곧바로 수정을 맡기기 전에 단순 재시작으로 해결되는 문제부터 거르면 API 비용을 크게 아낍니다.',
  },
  'SYNK 알림 고침': {
    stage: 'rsi',
    shortRole: '허용된 내부 오류 자동 수정 및 GPT 검수 반영',
    whyNeeded: '진단이 AI로 고칠 수 있다고 판정한 내부 도구 오류를 격리 사본에서 고치고 GPT 검수를 통과할 때만 자동 반영합니다.',
    founderTip: '무인 코드 수정은 반드시 수정 가능 파일 목록을 좁게 제한하고 타사 모델 검수를 통과해야만 올리게 설계하세요.',
  },
  'SYNK 운영 사본 갱신': {
    stage: 'ops',
    shortRole: 'Windows 예약용 안전 실행 사본 동기화',
    whyNeeded: '개발 중인 작업 폴더와 분리된 운영 사본을 5분마다 최신 master 코드로 맞춰 예약 작업이 흔들리지 않게 합니다.',
    founderTip: '사람이 작업 중인 폴더에서 자동 예약을 돌리면 충돌이 나므로 읽기 전용 운영 사본을 따로 두는 것이 안전합니다.',
  },
  'SYNK 공간 지킴이': {
    stage: 'backup',
    shortRole: 'C/D 드라이브 여유 공간 감시 및 오래된 임시 파일 정리',
    whyNeeded: 'C 드라이브 400GB, D 드라이브 700GB 여유 기준을 지키며 오래된 미디어와 git 잠금을 정리합니다.',
    founderTip: 'AI 영상과 모델을 다루다 보면 디스크가 금방 찹니다. 정리 전 클라우드 백업 대조를 먼저 하도록 안전장치를 두었습니다.',
  },
  'SYNK 수집': {
    stage: 'collect',
    shortRole: '정해진 시각에 공모전, 디자인, 오픈소스 수집 실행',
    whyNeeded: '수집 목록 정본을 30분마다 확인해 때가 된 수집 작업만 깨우고, 할 일이 없으면 AI를 부르지 않고 바로 끝냅니다.',
    founderTip: '모든 수집 주기를 한 파일에서 관리하면 어떤 정보를 어디서 얻고 있는지 한눈에 파악됩니다.',
  },
  'SYNK 예약큐': {
    stage: 'publish',
    shortRole: '완성된 콘텐츠를 회사 작업실 발행 대기열에 등록',
    whyNeeded: '검수가 끝난 콘텐츠만 회사 서버 예약큐에 넣고 빈 계정이나 부족한 비축량만 텔레그램으로 알립니다.',
    founderTip: '콘텐츠 제작과 실제 발행 사이를 대기열로 분리하면 중간 점검이 훨씬 쉬워집니다.',
  },
  'SYNK 매일 백업': {
    stage: 'backup',
    shortRole: '서버 DB, 설정, Claude 기억과 스킬 암호화 백업',
    whyNeeded: '매일 새벽 서버 데이터와 로컬 AI 기억, 스킬, 예약 설정을 암호화해 Google Drive 창고에 보관합니다.',
    founderTip: '코드뿐만 아니라 AI에게 가르쳐 둔 기억과 설정까지 백업해야 새 컴퓨터에서도 똑같이 일할 수 있습니다.',
  },
  'SYNK 작업 방식 백업': {
    stage: 'backup',
    shortRole: 'AI 지침, 스킬, 메모를 비공개 GitHub에 30분마다 백업',
    whyNeeded: '작업 스타일과 문서, 스킬 변경 사항을 수시로 동기화해 작업 환경 유실을 막습니다.',
    founderTip: '30분 단위 백업이 있어 실수로 설정을 망가뜨려도 언제든 직전 상태로 되돌릴 수 있습니다.',
  },
  'SYNK 복원 묶음 백업': {
    stage: 'backup',
    shortRole: '비공개 문서와 대화 기록을 암호화 증분 백업',
    whyNeeded: '공개 저장소에 올릴 수 없는 문서와 과거 AI 대화 기록을 매일 새벽 안전하게 암호화 보관합니다.',
    founderTip: '공개 코드 저장소와 비공개 자산 백업을 철저히 분리하면 보안 사고 위험이 사라집니다.',
  },
  'SYNK 조건부 시험': {
    stage: 'verify',
    shortRole: '로컬 PC 환경이 필요한 테스트 자동 실행',
    whyNeeded: '클라우드 GitHub 서버에 없는 Windows 전용 도구나 로컬 미디어가 필요한 시험을 이 PC에서 5분마다 확인해 돌립니다.',
    founderTip: '클라우드 CI가 못 보는 로컬 전용 기능을 자동으로 검증해 주는 사설 시험장입니다.',
  },
  'SYNK CI 빨간불 알림': {
    stage: 'ops',
    shortRole: 'GitHub Actions 테스트 실패 시 즉시 텔레그램 알림',
    whyNeeded: '코드 푸시 후 자동 테스트가 깨졌을 때만 10분 이내로 알려주어 장애를 빨리 잡게 합니다.',
    founderTip: '실패할 때만 1회 알리고 복구될 때 알려주므로 불필요한 알림이 없습니다.',
  },
  'SYNK 게시 성과 판정': {
    stage: 'ops',
    shortRole: 'SNS 조회수와 품질 관문 통과 효과 자동 집계',
    whyNeeded: '어떤 영상이 실제로 잘 나왔는지 숫자로 정리하고, 검수 관문이 지나치게 까다롭지 않은지 대조합니다.',
    founderTip: '감으로 콘텐츠를 판단하지 않고 72시간 성과 데이터를 모아 다음 기획 기준으로 삼습니다.',
  },
  'SYNK 스레드 21시 게시': {
    stage: 'publish',
    shortRole: '매일 밤 9시 최종 확인 통과 스레드 자동 발행',
    whyNeeded: '최종 확인을 통과한 편만 AI 비용 없이 브라우저 스크립트로 정시에 발행합니다.',
    founderTip: '정확한 시각에 맞춰 올리는 작업은 무거운 AI 대신 가벼운 결정론적 스크립트가 훨씬 안정적입니다.',
  },
  'SYNK_Hermes_Gateway_Recovery': {
    stage: 'ops',
    shortRole: '헤르메스 텔레그램 봇 게이트웨이 자동 복구',
    whyNeeded: '텔레그램 연결 프로세스가 예기치 않게 종료되었을 때 10분 안에 자동으로 다시 살려냅니다.',
    founderTip: '원격 지시 통로가 끊어지지 않게 지키는 심장박동 복구 장치입니다.',
  },
  'company-release-batch': {
    stage: 'publish',
    shortRole: '하루 2회 회사 서버 이미지 묶음 배포',
    whyNeeded: '아침 6시와 오후 5시에 준비된 변경 사항을 한 번에 묶어 회사 서버에 배포해 배포 대기 시간을 줄입니다.',
    founderTip: '작은 수정을 매번 따로 배포하면 속도가 떨어집니다. 묶음 배포로 리듬을 맞추면 안정성과 속도를 함께 얻습니다.',
  },
  'synk-monday-trend-scan-2': {
    stage: 'collect',
    shortRole: '매일 저녁 유튜브, 틱톡, 릴스, X 수요 스캔 및 기획 후보 생성',
    whyNeeded: '시드 채널에서 최근 급상승한 영상과 X 반응을 모아 다음 날 제작할 기획 후보를 자동으로 뽑습니다.',
    founderTip: '매일 저녁 시장에서 반응이 터진 포맷을 추려두면 다음 날 제작 AI가 바로 고품질 기획으로 이어갈 수 있습니다.',
  },
  'synk-beginner-collect': {
    stage: 'collect',
    shortRole: '초보 눈높이 주제와 GitHub/허깅페이스 인기 도구 수집',
    whyNeeded: '초보자가 궁금해하는 질문과 요즘 뜨는 오픈소스 도구를 매일 모아 콘텐츠 소재로 공급합니다.',
    founderTip: '기술 트렌드와 초보자 수요를 자동으로 이어주는 핵심 파이프라인입니다.',
  },
  'synk-sns-final-check': {
    stage: 'verify',
    shortRole: 'SNS 업로드 전 영상 시트와 최종 품질 독립 검수',
    whyNeeded: '영상이 완성되면 1/8초 띠지, 얼굴 일관성, 음량, 자막을 묶어 최종 검수 AI에게 깐깐하게 평가받습니다.',
    founderTip: '만든 쪽과 완전히 분리된 새 세션이 검수해야 퀄리티가 들쭉날쭉하지 않습니다.',
  },
  'synk-daily-lab-versions': {
    stage: 'build',
    shortRole: 'LAB 다국어 영상 판본 자동 생성 및 자막 검수',
    whyNeeded: '원본 영상을 여러 나라 언어와 문화에 맞게 번역하고 글자 깨짐과 뜻 검수까지 자동으로 마칩니다.',
    founderTip: '한 번 잘 만든 원본 콘텐츠를 여러 나라 채널로 복제 확장할 때 핵심 역할을 합니다.',
  },
  'synk-path-refresh': {
    stage: 'collect',
    shortRole: '유학, 비자, 일자리 공식 요강 하루 2회 대조 및 갱신',
    whyNeeded: '대학 요강과 비자 공지를 원문 대조와 딥리서치로 확인해 유학 앱 정보가 낡지 않게 지킵니다.',
    founderTip: '외부 정책이 자주 바뀌는 서비스는 AI 딥리서치와 원문 해시 대조를 엮어 두면 최신성을 유지할 수 있습니다.',
  },
  'synk-daily-mail-sweep': {
    stage: 'ops',
    shortRole: '구글 계정 9개 메일함 매일 훑기 및 중요 안내 요약',
    whyNeeded: '여러 계정에 흩어진 공모전 결과, 지원사업 안내, 플랫폼 경고를 매일 18시 30분에 10줄 이내로 모아 줍니다.',
    founderTip: '1인 기업가는 계정 여러 개를 쓰다 메일을 놓치기 쉽습니다. AI가 중요 메일만 추려주면 놓칠 일이 없습니다.',
  },
  'synk-weekly-audit': {
    stage: 'rsi',
    shortRole: '수동 실행용 영역별 시스템 구조 점검',
    whyNeeded: '예약, 콘텐츠, 워크플로우, 비용 네 영역 중 하나를 깊게 점검해 개선 후보를 도출합니다.',
    founderTip: '새 RSI 자동화 시스템이 가동되면 이 수동 점검의 지혜가 매주 자동으로 순환하게 됩니다.',
  },
  'automation-2': {
    stage: 'verify',
    shortRole: '솔리오 고객판 카드 대조 검수 및 배포 감시',
    whyNeeded: 'Codex가 솔리오 PC 앱의 결제/카드 대조 기능 검수와 설치본 검증 상태를 추적합니다.',
    founderTip: '돈과 결제가 걸린 기능은 별도 감시 태스크로 끝까지 완료를 추적하는 것이 안전합니다.',
  },
  'synk': {
    stage: 'ops',
    shortRole: 'Codex 작업 목록을 운영 홈 대시보드에 실시간 반영',
    whyNeeded: '지금 열려 있는 Codex 스레드들이 어디까지 진행되었는지 운영 홈으로 전달합니다.',
    founderTip: '여러 AI 세션을 동시에 돌릴 때 현재 상태를 한곳에 모으는 다리 역할을 합니다.',
  },
});

const GITHUB_ASSET_EXPLANATIONS = Object.freeze({
  'ComfyUI': {
    category: '이미지/영상 생성 엔진',
    shortRole: '노드 방식으로 AI 이미지, 영상, 업스케일 파이프라인을 조립하고 실행하는 핵심 로컬 엔진입니다.',
    beginnerTip: '클릭 몇 번으로 AI 모델들을 블록처럼 연결해 원하는 품질의 결과물을 반복 생산할 수 있습니다.',
    url: 'https://github.com/comfyanonymous/ComfyUI',
  },
  'ComfyUI-SeedVR2_VideoUpscaler': {
    category: 'ComfyUI 커스텀 노드',
    shortRole: '흐릿한 AI 생성 영상을 고해상도로 선명하게 복원해 주는 SeedVR2 업스케일러 노드입니다.',
    beginnerTip: '저해상도로 빠르게 테스트 영상을 뽑은 뒤 최종본만 선명하게 키울 때 시간과 비용을 크게 아껴줍니다.',
    url: 'https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler',
  },
  'ai-toolkit': {
    category: 'LoRA 모델 학습기',
    shortRole: '특정 인물이나 캐릭터, 브랜드 화풍을 AI 이미지 모델에 학습(LoRA)시키는 전용 훈련 도구입니다.',
    beginnerTip: '유호님 얼굴이나 SYNK 마스코트처럼 매번 똑같은 캐릭터를 일관되게 뽑아야 할 때 필수입니다.',
    url: 'https://github.com/ostris/ai-toolkit',
  },
  'seed-vc': {
    category: '음성 변환 (Voice Conversion)',
    shortRole: '기존 목소리의 억양과 감정은 살리면서 다른 사람 음색으로 자연스럽게 바꿔주는 제로샷 음성 변환 도구입니다.',
    beginnerTip: '더빙이나 다국어 영상 제작 시 감정선을 유지한 채 목소리만 바꿀 때 유용합니다.',
    url: 'https://github.com/Plachtaa/seed-vc',
  },
  'hermes-agent': {
    category: '개인 AI 비서 에이전트',
    shortRole: '텔레그램 같은 메신저와 로컬 PC 도구, 스케줄러를 연결해 자율적으로 일하게 만드는 에이전트 런타임입니다.',
    beginnerTip: '밖에서도 휴대폰으로 내 컴퓨터의 AI 워크플로우를 제어할 수 있게 해주는 핵심 뼈대입니다.',
    url: 'https://github.com/NousResearch/hermes-agent',
  },
  'cosyvoice': {
    category: '다국어 TTS 음성 합성',
    shortRole: '자연스러운 억양과 감정 표현이 가능한 오픈소스 텍스트 음성 변환 엔진입니다.',
    beginnerTip: '유료 TTS 비용을 줄이면서 로컬에서 대량 나레이션을 테스트할 때 활용합니다.',
    url: 'https://github.com/FunAudioLLM/CosyVoice',
  },
  'fish-speech': {
    category: '고품질 오픈소스 TTS',
    shortRole: '다국어 발음과 짧은 음성 복제 성능이 뛰어난 최신 오픈소스 음성 합성 모델 실행기입니다.',
    beginnerTip: '한국어, 영어, 일본어 등 여러 언어 나레이션을 한 엔진에서 실험할 수 있습니다.',
    url: 'https://github.com/fishaudio/fish-speech',
  },
  'demucs': {
    category: 'AI 음원 분리 (보컬/배경음)',
    shortRole: '영상이나 음악 파일에서 사람 목소리, 드럼, 베이스, 반주를 깨끗하게 분리합니다.',
    beginnerTip: '유튜브 참고 영상에서 배경음악만 빼거나 목소리만 깔끔하게 따서 분석할 때 씁니다.',
    url: 'https://github.com/facebookresearch/demucs',
  },
  'mmaudio': {
    category: '영상 맞춤 AI 효과음 생성',
    shortRole: '무음 영상의 화면 움직임과 맥락을 보고 그 장면에 어울리는 효과음과 배경소리를 자동 생성합니다.',
    beginnerTip: 'AI로 만든 영상은 소리가 없으면 밋밋합니다. 장면에 딱 맞는 효과음을 자동으로 채워 완성도를 높입니다.',
    url: 'https://github.com/hkchengrex/MMAudio',
  },
  'hunyuan-foley': {
    category: '폴리(효과음) 생성 도구',
    shortRole: '영상 속 발걸음, 문 여닫는 소리 같은 물리적 효과음을 정밀하게 만들어 주는 오디오 생성 모델입니다.',
    beginnerTip: '고품질 광고 영상의 현장감 있는 효과음을 무료 오픈소스로 시험할 때 사용합니다.',
    url: 'https://github.com/Tencent-Hunyuan/HunyuanVideo-Foley',
  },
  'clap': {
    category: '소리 의미 분류 및 검색',
    shortRole: '오디오 클립과 텍스트 설명이 서로 얼마나 잘 맞는지 점수를 매기고 소리를 분류하는 도구입니다.',
    beginnerTip: '생성된 배경음악이나 효과음이 의도한 분위기와 맞는지 자동으로 점검할 때 쓰입니다.',
    url: 'https://github.com/LAION-AI/CLAP',
  },
  'qwen-align': {
    category: '음성 자막 정밀 정렬기',
    shortRole: '음성 파일과 대본을 단어 단위 밀리초 정밀도로 맞춰 자막 싱크를 자동으로 잡아줍니다.',
    beginnerTip: '쇼츠나 릴스의 빠른 자막 타이밍을 사람 손으로 맞추지 않고 자동화할 때 아주 유용합니다.',
    url: 'https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B',
  },
  'rife': {
    category: '영상 프레임 보간 (부드럽게)',
    shortRole: '초당 프레임 수가 적은 AI 영상을 60fps처럼 부드럽게 중간 프레임을 채워 줍니다.',
    beginnerTip: '뚝뚝 끊겨 보이는 AI 영상의 움직임을 매끄럽게 보정할 때 씁니다.',
    url: 'https://github.com/hzwer/ECCV2022-RIFE',
  },
  'sam': {
    category: '이미지/영상 객체 자동 분리 (누끼)',
    shortRole: '사진이나 영상에서 특정 사물이나 인물만 정밀하게 오려내는 Meta의 세그멘테이션 도구입니다.',
    beginnerTip: '합성 장면에서 배경을 지우거나 특정 인물만 따로 떼어내야 할 때 쓰입니다.',
    url: 'https://github.com/facebookresearch/segment-anything',
  },
  'last30days': {
    category: '외부 AI 스킬 (최근 30일 트렌드)',
    shortRole: '지난 30일간 레딧, X, 유튜브, 웹에서 화제가 된 주제를 빠르게 요약해 주는 외부 스킬입니다.',
    beginnerTip: '지금 사람들이 실제로 무엇을 궁금해하고 떠드는지 빠르게 조사할 때 붙여서 씁니다.',
    url: 'https://github.com/mvanhorn/last30days-skill',
  },
  'remotion-create': {
    category: '외부 AI 스킬 (Remotion 제작)',
    shortRole: 'React 코드로 모션 그래픽과 자동화 영상을 짜도록 AI에게 규칙을 알려주는 Remotion 공식 스킬입니다.',
    beginnerTip: '자막, 그래프, 카드 뉴스 같은 템플릿 영상을 코드로 대량 자동 렌더링할 때 씁니다.',
    url: 'https://github.com/remotion-dev/remotion',
  },
  'remotion-markup': {
    category: '외부 AI 스킬 (Remotion 마크업)',
    shortRole: 'Remotion 영상 씬의 레이아웃과 타이포그래피를 안정적으로 짜도록 돕는 스킬입니다.',
    beginnerTip: 'AI가 영상 레이아웃 코드를 짤 때 화면이 깨지지 않게 기준을 잡아줍니다.',
    url: 'https://github.com/remotion-dev/remotion',
  },
  'remotion-captions': {
    category: '외부 AI 스킬 (Remotion 자막)',
    shortRole: '단어 단위로 튀어 오르는 쇼츠 스타일 자막을 Remotion으로 구현하는 스킬입니다.',
    beginnerTip: '릴스와 쇼츠의 가독성 높은 동적 자막을 코드로 통일할 수 있습니다.',
    url: 'https://github.com/remotion-dev/remotion',
  },
  'remotion-render': {
    category: '외부 AI 스킬 (Remotion 렌더링)',
    shortRole: '완성된 Remotion 프로젝트를 MP4 영상과 오디오 트랙으로 안전하게 뽑아내는 스킬입니다.',
    beginnerTip: '렌더링 옵션 실수로 화질이나 음질이 깨지는 일을 막아줍니다.',
    url: 'https://github.com/remotion-dev/remotion',
  },
  'remotion-studio': {
    category: '외부 AI 스킬 (Remotion 미리보기)',
    shortRole: 'Remotion 스튜디오 프리뷰 환경과 타임라인 디버깅을 다루는 스킬입니다.',
    beginnerTip: '영상 수정 결과를 브라우저에서 바로 확인하며 다듬을 때 씁니다.',
    url: 'https://github.com/remotion-dev/remotion',
  },
  'hyperframes': {
    category: '외부 AI 스킬 (HyperFrames 영상)',
    shortRole: 'HTML과 CSS 기반의 모션 그래픽 영상을 조립하고 렌더링하는 HyperFrames 스킬 묶음입니다.',
    beginnerTip: '기존에 만든 브랜드 오프닝 영상을 재현하거나 타이밍을 정밀하게 수정할 때 씁니다.',
  },
  'higgsfield-generate': {
    category: '외부 AI 스킬 (Higgsfield 생성)',
    shortRole: 'Higgsfield CLI로 고품질 이미지, 영상, 광고 컷, 3D 자산을 생성하는 스킬입니다.',
    beginnerTip: '유료 API를 무작정 쓰지 않고 정해진 제작 워크플로우 안에서 영상 컷을 뽑을 때 씁니다.',
  },
  'claude-plugins-official': {
    category: 'Claude 공식 마켓플레이스',
    shortRole: 'Anthropic이 공식으로 제공하는 Claude Code용 플러그인 모음 저장소입니다.',
    beginnerTip: '검증된 공식 확장 기능을 클릭 한 번으로 불러와 쓸 수 있습니다.',
    url: 'https://github.com/anthropics/claude-plugins-official',
  },
  'openai-codex': {
    category: 'Claude용 Codex 연동 플러그인',
    shortRole: 'Claude Code 안에서 OpenAI Codex 모델을 호출해 교차 검수나 보조 작업을 시키는 플러그인입니다.',
    beginnerTip: 'Claude와 GPT를 한 작업 흐름 안에서 자연스럽게 번갈아 쓰기 위해 설치했습니다.',
    url: 'https://github.com/openai/codex-plugin-cc',
  },
  'supabase-agent-skills': {
    category: 'Supabase 데이터베이스 스킬',
    shortRole: 'Postgres 쿼리 최적화와 Supabase 보안 규칙(RLS)을 실수 없이 짜게 돕는 공식 스킬입니다.',
    beginnerTip: 'DB 설계나 보안 정책을 짤 때 AI가 엉터리 SQL을 쓰지 않게 막아줍니다.',
    url: 'https://github.com/supabase/agent-skills',
  },
  'lemo-opuscar': {
    category: '참고/실험 GitHub 저장소',
    shortRole: '외부에서 클론해 둔 오픈소스 에이전트/자동화 참고 저장소입니다.',
    beginnerTip: '다른 개발자가 에이전트 구조를 어떻게 짰는지 뜯어보고 좋은 아이디어만 흡수할 때 참고합니다.',
    url: 'https://github.com/lemomo-ai/lemo-opuscar',
  },
  'security-audit-skill': {
    category: '보안 감사 및 격리 시험 사본',
    shortRole: '조건부 시험 일꾼과 보안 감사 스킬 검증용으로 연결된 외부 도구 폴더입니다.',
    beginnerTip: '보안 취약점을 자동으로 훑는 스킬과 격리 실행 테스트에 활용됩니다.',
  },
});

const HUGGINGFACE_EXPLANATIONS = Object.freeze({
  'adefossez/HTDemucs': {
    task: '음원 분리',
    shortRole: '오디오에서 보컬, 드럼, 베이스, 기타 반주를 스튜디오급 품질로 분리하는 모델입니다.',
    beginnerTip: '영상 배경음 검사나 나레이션 깔끔하게 따기 작업의 핵심 엔진입니다.',
  },
  'adefossez/HTDemucs-ft': {
    task: '음원 분리',
    shortRole: '기본 HTDemucs를 미세 조정(Fine-tuned)해 분리 정확도를 한층 끌어올린 정밀 버전입니다.',
    beginnerTip: '일반 모델로 보컬과 배경음이 살짝 섞여 나올 때 이 정밀 버전을 쓰면 깔끔하게 갈라집니다.',
  },
  'audeering/wav2vec2-large-robust-12-ft-emotion-msp-dim': {
    task: '품질 평가 / 분류',
    shortRole: '목소리 녹음에서 화자의 감정 각성도, 긍정성, 지배력을 수치로 측정하는 감정 분석 모델입니다.',
    beginnerTip: 'AI 나레이션이 로봇처럼 무미건조하지 않고 감정이 살아 있는지 자동으로 점수 매길 때 씁니다.',
  },
  'audeering/wav2vec2-large-robust-6-ft-age-gender': {
    task: '품질 평가 / 분류',
    shortRole: '음성 파일만 듣고 말하는 사람의 연령대와 성별 특성을 판별하는 모델입니다.',
    beginnerTip: '생성된 성우 목소리가 기획한 캐릭터(어린이, 청년, 노년 등)와 맞는지 자동 검수할 수 있습니다.',
  },
  'black-forest-labs/flux-3-image-klein-comfy': {
    task: '이미지 생성',
    shortRole: '가볍고 빠른 고화질 이미지 생성을 위해 ComfyUI용으로 패키징된 FLUX.3 Klein 모델입니다.',
    beginnerTip: '로컬 GPU(RTX 5090 등)에서 외부 API 비용 없이 빠르게 시안을 뽑아볼 수 있습니다.',
  },
  'Comfy-Org/MiniMax-H3': {
    task: '영상 / 업스케일',
    shortRole: 'ComfyUI에서 MiniMax 기반 영상 생성 파이프라인을 돌리기 위한 모델 묶음입니다.',
    beginnerTip: '과거 로컬 영상 생성 실험을 위해 받아 둔 모델입니다. 현재 주력 클라우드 경로와 비교해 유휴 여부를 볼 수 있습니다.',
  },
  'google/siglip2-base-patch16-512': {
    task: '품질 평가 / 분류',
    shortRole: '이미지와 텍스트 설명이 서로 얼마나 잘 맞는지 이해하는 Google의 최신 시각 언어 임베딩 모델입니다.',
    beginnerTip: '생성된 그림이 프롬프트 의도와 맞는지, 중복 컷은 없는지 AI 비용 없이 로컬에서 1차 선별합니다.',
  },
  'laion/clap-htsat-unfused': {
    task: '품질 평가 / 분류',
    shortRole: '소리와 텍스트 문장을 같은 공간에 매핑해 오디오 내용 검색과 품질 판별을 수행하는 모델입니다.',
    beginnerTip: '효과음이나 배경음악이 장면에 맞는지 자동으로 판별할 때 쓰입니다.',
  },
  'mobiuslabsgmbh/faster-whisper-large-v3-turbo': {
    task: '음성인식',
    shortRole: 'Whisper Large v3를 경량 고속화해 매우 빠른 속도로 음성을 글자로 받아쓰는 모델입니다.',
    beginnerTip: '영상 자막 생성이나 말 빠르기 검사, 받아쓰기 품질 확인 시 로컬에서 무료로 초고속 처리합니다.',
  },
  'Systran/faster-whisper-large-v3': {
    task: '음성인식',
    shortRole: '가장 높은 한국어/다국어 정확도를 내는 Faster-Whisper 최상위 받아쓰기 모델입니다.',
    beginnerTip: '최종 영상 검수에서 발음이 뭉개지거나 자막이 틀린 곳을 짚어낼 때 기준 모델로 활용합니다.',
  },
  'Systran/faster-whisper-medium': {
    task: '음성인식',
    shortRole: '정확도와 속도의 균형이 잡힌 중형 Faster-Whisper 음성 인식 모델입니다.',
    beginnerTip: '메모리가 부족하거나 빠른 일괄 처리가 필요할 때 씁니다.',
  },
  'Systran/faster-whisper-small': {
    task: '음성인식',
    shortRole: '가볍게 동작하는 소형 다국어 음성 인식 모델입니다.',
    beginnerTip: '빠른 초안 자막이나 간단한 음성 유무 확인에 적합합니다.',
  },
  'Systran/faster-whisper-small.en': {
    task: '음성인식',
    shortRole: '영어 전용으로 최적화된 가벼운 음성 인식 모델입니다.',
    beginnerTip: '영어 콘텐츠(LAB 영어, PULSE 영어)의 1차 대사 확인을 빠르게 돌릴 때 씁니다.',
  },
  'Systran/faster-whisper-base': {
    task: '음성인식',
    shortRole: '가장 가볍고 빠르게 돌아가는 초소형 음성 인식 모델입니다.',
    beginnerTip: '대량 영상에서 말소리가 있는지 없는지 0.1초 단위로 훑을 때 유용합니다.',
  },
  'numz/SeedVR2_comfyUI': {
    task: '영상 / 업스케일',
    shortRole: '영상 해상도를 깨짐 없이 끌어올리고 디테일을 복원하는 SeedVR2 모델 가중치입니다.',
    beginnerTip: '최종 납품 영상이나 공모전 출품작의 화질을 한 단계 올릴 때 ComfyUI에서 불러씁니다.',
  },
  'nvidia/bigvgan_v2_44khz_128band_512x': {
    task: 'TTS / 목소리',
    shortRole: '음성 스펙트로그램을 고음질 44.1kHz 실제 오디오 파형으로 복원하는 NVIDIA 신경망 보코더입니다.',
    beginnerTip: 'TTS나 음성 변환 결과물의 기계음 잡음을 없애고 또렷한 음질을 만들 때 뒤단에서 일합니다.',
  },
  'stabilityai/stable-audio-3-medium': {
    task: '음악 / 효과음',
    shortRole: '텍스트 설명만으로 배경음악과 사운드트랙을 만들어 주는 Stability AI의 오픈소스 오디오 생성 모델입니다.',
    beginnerTip: '저작권 걱정 없는 배경음악을 로컬에서 직접 생성해 테스트할 때 쓰입니다.',
  },
  'Tongyi-MAI/Z-Image-Turbo': {
    task: '이미지 생성',
    shortRole: '단 몇 스텝 만에 고해상도 실사 이미지를 뽑아내고 LoRA 학습 베이스로도 쓰는 초고속 이미지 모델입니다.',
    beginnerTip: 'Apache 2.0 상업용 라이선스라 1인 기업가가 자체 캐릭터 LoRA를 굽고 이미지를 뽑기에 가장 부담이 없습니다.',
  },
  'Qwen/Qwen3-ForcedAligner-0.6B': {
    task: '음성인식',
    shortRole: '대사와 오디오 파일을 1:1 타임스탬프로 정밀 정렬해 주는 Qwen 경량 정렬 모델입니다.',
    beginnerTip: '입 모양 싱크 검사나 단어별 강조 자막 타이밍을 맞출 때 필수적입니다.',
  },
  'q121235/h3-conditioner': {
    archived: true,
    task: '영상 / 업스케일',
    shortRole: 'SYNK가 직접 포크 또는 구축해 테스트한 H3 영상 생성용 컨디셔너 스페이스입니다.',
    beginnerTip: '클라우드 스페이스로 띄워 로컬 GPU 없이 영상 조건 실험을 돌릴 때 사용했습니다.',
  },
  'q121235/h3-generator': {
    archived: true,
    task: '영상 / 업스케일',
    shortRole: 'SYNK가 직접 구축해 테스트한 H3 영상 생성기 스페이스입니다.',
    beginnerTip: '원격 GPU 공간에서 영상 생성 워크플로우를 시험하기 위해 만든 전용 스페이스입니다.',
  },
  'q121235/pulse-lora-render': {
    task: '이미지 생성',
    shortRole: 'PULSE 브랜드 인물 LoRA를 클라우드에서 렌더링해 시험하기 위해 만든 개인 스페이스입니다.',
    beginnerTip: '학습한 LoRA 결과물을 팀원이나 다른 PC에서도 테스트할 수 있게 올려 둔 공간입니다.',
  },
  'ACE-Step/Ace-Step-v1.5': {
    task: '음악 / 효과음',
    shortRole: '보컬과 반주가 포함된 완성곡을 빠르게 생성하는 오픈소스 AI 작곡 스페이스입니다.',
    beginnerTip: '유료 음악 생성 구독 전 오픈소스로 곡 퀄리티를 벤치마킹할 때 참고했습니다.',
  },
  'Qwen/Qwen3-TTS': {
    task: 'TTS / 목소리',
    shortRole: '자연스러운 다국어 음성과 감정 톤을 구현하는 Qwen 최신 TTS 데모 스페이스입니다.',
    beginnerTip: '다국어 학습 앱이나 영상 나레이션용 목소리 후보를 테스트할 때 씁니다.',
  },
  'k2-fsa/OmniVoice': {
    task: 'TTS / 목소리',
    shortRole: '제로샷 음성 복제와 다양한 억양 합성을 지원하는 OmniVoice 스페이스입니다.',
    beginnerTip: '짧은 샘플 음성으로 새 성우 톤을 테스트할 때 유용합니다.',
  },
  'tencent/Hunyuan3D-2.1': {
    task: '3D 생성',
    shortRole: '단일 이미지나 텍스트에서 텍스처가 입혀진 3D 모델(GLB)을 만들어 주는 텐센트 3D 스페이스입니다.',
    beginnerTip: '웹사이트나 게임에 들어갈 3D 소품과 마스코트 시안을 빠르게 뽑아볼 때 활용합니다.',
  },
  'microsoft/TRELLIS.2': {
    task: '3D 생성',
    shortRole: '고정밀 3D 메쉬와 재질을 생성하는 Microsoft의 3D 에셋 생성 스페이스입니다.',
    beginnerTip: '3D 디자이너 없이도 웹 인터랙션용 3D 오브젝트를 시제품으로 만들 수 있게 해줍니다.',
  },
  'briaai/BRIA-RMBG-2.0': {
    task: '이미지 생성',
    shortRole: '머리카락과 반투명 경계까지 정밀하게 배경을 제거해 주는 상업용 친화 누끼 모델 스페이스입니다.',
    beginnerTip: '제품 사진이나 캐릭터 배경 제거를 깔끔하게 처리할 때 씁니다.',
  },
  'akhaliq/sam3': {
    task: '이미지 생성',
    shortRole: '이미지 및 영상 속 원하는 객체를 클릭만으로 분리하는 SAM3 데모 스페이스입니다.',
    beginnerTip: '장면 일부만 마스킹해 합성할 때 테스트용으로 참고했습니다.',
  },
  'jasperai/LBM_relighting': {
    task: '이미지 생성',
    shortRole: '기존 사진이나 생성 이미지의 조명 방향과 분위기를 자연스럽게 다시 칠해 주는 리라이팅 스페이스입니다.',
    beginnerTip: '합성한 인물이 배경 조명과 겉돌 때 빛을 맞춰 슬롭 느낌을 지우는 데 도움을 줍니다.',
  },
  'qwen3.8': {
    task: '로컬 LLM',
    shortRole: '내 PC GPU/메모리에서 인터넷과 API 과금 없이 바로 대화하고 시험할 수 있는 Ollama 로컬 언어 모델입니다.',
    beginnerTip: '민감한 문서를 외부 클라우드로 보내지 않고 로컬에서 테스트하거나 오프라인 보조 모델로 쓸 수 있습니다.',
  },
});

function inferWorkflowExplanation(item) {
  const exact = WORKFLOW_EXPLANATIONS[item.id] || WORKFLOW_EXPLANATIONS[item.name];
  if (exact) return exact;

  const text = `${item.name} ${item.description || ''} ${item.codePath || ''}`.toLowerCase();
  let stage = item.stage || 'ops';
  if (/수집|스캔|조사|공모|메일|참고|트렌드|딥리서치|x 실시간/.test(text)) stage = 'collect';
  else if (/제작|판본|굽기|생성|시안|블로그|티스토리|시댄스|의뢰 확인/.test(text)) stage = 'build';
  else if (/검사|검수|시험|대조|관문|ci|audit|check|verify|eval/.test(text)) stage = 'verify';
  else if (/게시|발행|배포|올리기|예약큐|공개|댓글 dm|지도 갱신|동기화/.test(text)) stage = 'publish';
  else if (/백업|보존|공간|지킴이|정리|복원|상태 기록|버려진|차례/.test(text)) stage = 'backup';
  else if (/건강|자기개선|구조 점검|훅|주입|압축/.test(text)) stage = 'rsi';

  const shortRole = item.description
    ? item.description.split(/[.!?]/)[0].trim().slice(0, 90)
    : `${item.actorLabel || '자동화'} 영역에서 실행되는 작업입니다.`;

  const stageObj = STAGES.find((s) => s.id === stage) || STAGES[4];
  return {
    stage,
    shortRole,
    whyNeeded: item.isOneOff
      ? '특정 날짜나 캠페인 마감을 처리하기 위해 등록된 1회성 또는 기간 한정 예약 작업입니다.'
      : `${stageObj.name} 단계에서 사람이 매번 손대지 않아도 일정한 품질과 속도를 유지하도록 자동화한 흐름입니다.`,
    founderTip: item.isOneOff
      ? '기간이 지난 1회성 예약은 목록이 어지러워지지 않도록 주기적으로 정리하거나 꺼 두는 편이 좋습니다.'
      : stageObj.beginnerTip,
  };
}

function inferHuggingFaceExplanation(repoId, kind) {
  const exact = HUGGINGFACE_EXPLANATIONS[repoId];
  if (exact) return exact;

  const lower = String(repoId || '').toLowerCase();
  let task = '기타 AI 모델';
  let shortRole = '로컬 생성, 분석, 실험을 위해 내려받은 AI 모델 또는 스페이스입니다.';
  let beginnerTip = '지금 실제로 부르는 워크플로우가 없다면 용량이 큰 모델부터 정리 후보로 검토해 보세요.';

  if (/whisper|transcribe|align/.test(lower)) {
    task = '음성인식';
    shortRole = '음성을 텍스트 자막으로 변환하거나 발화 시간표를 맞추는 음성 인식 자산입니다.';
    beginnerTip = '자막 자동 생성과 발음 검수에 쓰며, 같은 계열 모델이 여러 크기라면 주력 1~2개만 남기는 것이 좋습니다.';
  } else if (/demucs|roformer|separator/.test(lower)) {
    task = '음원 분리';
    shortRole = '오디오에서 목소리와 배경음악, 효과음을 분리하는 음원 분리 자산입니다.';
    beginnerTip = '목소리와 배경음악 음량 균형을 검사하거나 깔끔한 소스를 추출할 때 씁니다.';
  } else if (/tts|voice|speech|bigvgan/.test(lower)) {
    task = 'TTS / 목소리';
    shortRole = '텍스트를 자연스러운 사람 목소리로 합성하거나 음색을 다듬는 음성 자산입니다.';
    beginnerTip: '외부 유료 TTS 대신 로컬 테스트나 다국어 데모를 돌릴 때 유용합니다.';
  } else if (/audio|music|ace-step|mmaudio|foley/.test(lower)) {
    task = '음악 / 효과음';
    shortRole = '장면에 어울리는 배경음악이나 물리 효과음을 생성하는 오디오 모델입니다.';
    beginnerTip: '영상의 완성도를 결정짓는 배경음과 효과음을 무료 오픈소스로 실험할 수 있습니다.';
  } else if (/3d|trellis|hunyuan3d|blender/.test(lower)) {
    task = '3D 생성';
    shortRole = '이미지나 프롬프트에서 3D 메쉬와 텍스처를 생성하거나 렌더링하는 3D 자산입니다.';
    beginnerTip: '웹페이지 3D 소품이나 게임 오브젝트 초안을 빠르게 뽑을 때 활용합니다.';
  } else if (/seedvr|imagesr|h3|video|upscale/.test(lower)) {
    task = '영상 / 업스케일';
    shortRole = 'AI 영상을 생성하거나 저해상도 영상 화질을 선명하게 복원하는 모델입니다.';
    beginnerTip: '용량이 큰 편이므로 현재 쓰는 파이프라인에 연결되어 있는지 주기적으로 확인하세요.';
  } else if (/flux|image|rmbg|sam|relight|lora|vae|clip|text_encoder|diffusion|z-image/.test(lower)) {
    task = '이미지 생성';
    shortRole = '고품질 이미지를 생성하거나 누끼, 조명 보정, LoRA 학습을 돕는 시각 AI 자산입니다.';
    beginnerTip: '로컬 GPU로 이미지를 뽑고 캐릭터를 일관되게 학습시킬 때 핵심 부품으로 작동합니다.';
  } else if (/siglip|clap|wav2vec|emotion|age-gender/.test(lower)) {
    task = '품질 평가 / 분류';
    shortRole = '이미지와 소리의 품질, 감정, 적합성을 점수로 자동 채점하는 평가 모델입니다.';
    beginnerTip: '비싼 상용 LLM을 부르기 전에 로컬에서 저품질 결과물을 걸러내는 데 효과적입니다.';
  } else if (kind === 'ollama') {
    task = '로컬 LLM';
    shortRole = '내 PC에서 외부 서버 연결 없이 실행하는 로컬 언어 모델입니다.';
    beginnerTip: '오프라인 문서 요약이나 보안이 민감한 내부 테스트에 유용합니다.';
  }

  return { task, shortRole, beginnerTip };
}

function inferGithubExplanation(name, kind) {
  const exact = GITHUB_ASSET_EXPLANATIONS[name];
  if (exact) return exact;

  if (kind === 'own-repo') {
    return {
      category: '내 프로젝트 저장소',
      shortRole: 'SYNK 플랫폼, 홈페이지, 백엔드, 공개 문서 등 직접 개발하고 운영하는 Git 저장소입니다.',
      beginnerTip: '외부에서 받은 오픈소스와 내 서비스 코드를 분리해 봐야 자산 관리가 섞이지 않습니다.',
      url: '',
    };
  }
  if (kind === 'skill') {
    return {
      category: 'AI 에이전트 스킬',
      shortRole: `${name} 작업을 AI 에이전트가 정해진 절차대로 실수 없이 처리하도록 가르치는 지침 꾸러미입니다.`,
      beginnerTip: '반복해서 설명해야 하는 작업 순서를 스킬 파일 하나로 만들어 두면 매번 같은 퀄리티가 나옵니다.',
      url: '',
    };
  }
  if (kind === 'plugin') {
    return {
      category: 'Claude 플러그인',
      shortRole: `Claude Code에 외부 서비스나 전문 도구를 연결해 주는 ${name} 확장 플러그인입니다.`,
      beginnerTip: '직접 API 연동 코드를 짜지 않고 검증된 플러그인을 붙이면 개발 속도가 훨씬 빨라집니다.',
      url: '',
    };
  }
  if (kind === 'comfy-node') {
    return {
      category: 'ComfyUI 커스텀 노드',
      shortRole: `ComfyUI 안에서 ${name} 기능을 확장 블록으로 추가해 주는 오픈소스 노드입니다.`,
      beginnerTip: '필요한 노드만 남기고 안 쓰는 노드는 비워야 ComfyUI 실행 충돌을 막을 수 있습니다.',
      url: '',
    };
  }
  return {
    category: '외부 오픈소스 도구',
    shortRole: `${name} 작업을 로컬에서 실행하거나 실험하기 위해 내려받은 외부 GitHub 도구입니다.`,
    beginnerTip: '실제 워크플로우에 연결된 도구인지, 테스트 후 남겨 둔 도구인지 구분해 관리하는 것이 좋습니다.',
    url: '',
  };
}

module.exports = {
  STAGES,
  ACTORS,
  WORKFLOW_EXPLANATIONS,
  GITHUB_ASSET_EXPLANATIONS,
  HUGGINGFACE_EXPLANATIONS,
  inferWorkflowExplanation,
  inferHuggingFaceExplanation,
  inferGithubExplanation,
};
