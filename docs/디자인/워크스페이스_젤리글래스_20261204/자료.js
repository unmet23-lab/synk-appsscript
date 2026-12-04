// 워크스페이스 젤리 유리 시안의 예시 자료(2026-12-04). 사람, 고객, 대화는 지어낸 예시다.
// 그림은 저장소에 이미 있는 우리 작품(SNS 표지, PULSE 장면)을 부른다. 자리 셋은 짓기.cjs가 배포본에서 a/로 바꾼다.
const A = {
  pulse: '../PULSE고객앱_다시짓기_20261124/assets/',
  lab: '../워크스페이스_다시짓기_20261124/시안/img/',
  logo: '../워크스페이스_다시짓기_20261124/시안2/',
  jelly: './젤리/',
  // 사람 사진은 PULSE의 우리 AI 모델이다. 실제 직원이 아니다
  face: './얼굴/',
};
const IMG = {
  'cut-03': A.pulse + 'cut-03.webp',
  'cut-05': A.pulse + 'cut-05.webp',
  deopda: A.lab + 'cover-lab-deopda.jpg',
  deomeogeo: A.lab + 'cover-lab-deomeogeo.jpg',
  geojeol: A.lab + 'cover-lab-geojeol.jpg',
  privacy: A.lab + 'cover-brief-privacy.jpg',
};
const LOGO = A.logo + '로고_먹.svg';
const CO = {
  LAB: { name: 'LAB 한국어', short: 'LAB', word: '한국어', color: '#F96859' },
  SHIFT: { name: 'SHIFT AI 강의', short: 'SHIFT', word: 'AI 강의', color: '#3D6BC9' },
  PULSE: { name: 'PULSE 광고', short: 'PULSE', word: '광고', color: '#99295D' },
  PATH: { name: 'PATH 유학', short: 'PATH', word: '유학', color: '#526956' },
  SYNK: { name: 'SYNK', short: 'SYNK', color: '#1B1A17' },
};
// 방은 지금 앱의 WS_ROOMS와 같은 여섯이다. 이름은 회사 영문 대신 그 방에서 하는 일로 부른다(「PATH 상담」이 무슨 뜻인지 모른다, 12-04 맹검).
// 오브제가 하는 일은 누르면 한 번 보이는 장면이다.
const ROOMS = [
  { id: 'lab', name: '한국어 교실', color: '#F96859', job: '말풍선 속 「가」가 톡 튀어 올라요' },
  { id: 'shift', name: 'AI 강의', color: '#3D6BC9', job: '노트북 화면에 강의가 켜져요' },
  { id: 'pulse', name: '광고 촬영', color: '#99295D', job: '슬레이트가 딱 닫혀요' },
  { id: 'path', name: '유학 상담', color: '#526956', job: '비행기가 날아 태극기 앞에 내려앉아요' },
  { id: 'lounge', name: '메신저 라운지', color: '#1B1A17', job: '솔리오가 답장을 써서 보내요' },
  { id: 'desk', name: '제작 책상', color: '#8F7BD8', job: '연필이 그림에 해를 그려 넣어요' },
];
// 예시 날짜는 여는 날부터 센다(하루가 지나자 머리의 오늘 날짜와 카드 날짜가 어긋났다). 요일은 글에 적지 않는다
const dayFrom = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
// rank: 0 고객이 기다림, 1 동료가 기다림, 2 오늘까지이거나 지남, 3 그 밖. 지금 앱의 순서(marin-home.js wsRankOf)와 같고, 같은 칸은 날짜가 이른 것부터 둔다
// 카드 한 장은 한 방에만 둔다(지금 앱처럼 메신저 할 일은 라운지로). 방 숫자를 더하면 오늘 장수가 된다(방 숫자 합 11장과 오늘 8장이 어긋났다, 12-04 맹검 2차).
const ITEMS = [
  { id: 'p1', co: 'PULSE', rooms: ['pulse'], rank: 0, kind: '고객 편집본', who: '카페 봄날 사장님', due: '오늘', title: '카페 봄날 광고, 2차 편집본 확인',
    why: '고객이 기다려요', body: '사장님이 「딸기 라떼 장면을 더 길게」라고 하셔서 4초를 늘렸어요. 괜찮으면 사장님께 보내 주세요.', img: 'cut-05', shape: 'wide', play: '0:34',
    acts: [{ k: 'send', label: '사장님께 보내기', primary: true, done: '사장님께 보냈어요' }, { k: 'note', label: '고칠 점 적기', done: '고칠 점을 편집 담당에게 보냈어요' }] },
  // 휴대폰 첫 세로 카드에는 말풍선이 가장 단출한 표지를 둔다(작은 표지에 네 줄 말풍선과 노란 강조가 몰려 거칠었다, 12-04 맹검 3차). 「오후 1시」는 붙은 칸으로 한 줄에 둔다.
  { id: 'm1', co: 'LAB', rooms: ['lounge'], rank: 1, kind: '메신저 할 일', who: '김하린', due: '오늘', title: '오후\u00a01시 몽골 유튜브 자막 확인',
    why: '김하린 님이 답을 기다려요', body: '「조금만 더」를 몽골어 두\u00a0가지로 넣었어요. 아이들이 더 잘 알아듣는 쪽을 골라 주세요.', img: 'deomeogeo', shape: 'tall', play: '0:58',
    acts: [{ k: 'pick', label: '자막 고르기', primary: true, done: '고른 자막을 김하린 님께 보냈어요' }, { k: 'chat', label: '대화 열기' }] },
  { id: 'c1', co: 'SHIFT', rooms: ['shift'], rank: 2, kind: '강의 자료', who: '중소기업 3곳', due: '오늘 14:00', title: 'AI 자동화 강의 자료 확인',
    why: '오늘 오후 2시까지예요', body: '다음 주 강의에 쓸 32쪽 자료예요. 7쪽의 사례만 새로 바뀌었어요.', big: '32', bigUnit: '쪽',
    acts: [{ k: 'done', label: '확인했어요', primary: true, done: '확인으로 표시했어요' }, { k: 'open', label: '자료 열기' }] },
  { id: 'a1', co: 'PATH', rooms: ['path'], rank: 2, kind: '상담', who: '신입생 바트에르덴', due: '오늘 15:00', title: '신입생 체류 서류 안내 상담',
    why: '오늘 오후 3시예요', body: '외국인 등록 서류가 하나 빠졌어요. 상담 전에 빠진 서류 목록을 한 번 봐 주세요.', big: '15:00', bigUnit: '',
    acts: [{ k: 'ready', label: '준비됐어요', primary: true, done: '상담 준비를 끝냈어요' }, { k: 'open', label: '서류 목록 열기' }] },
  // 카드는 지금 앱이 사람에게 주는 일만 둔다. SNS 게시는 AI가 확인하고 올리므로 승인 카드를 두지 않는다(유호님 12-04)
  { id: 's1', co: 'LAB', rooms: ['lab'], rank: 3, kind: '수업 준비', who: '몽골 어린이 반', due: '내일', title: '뜨겁다 편 수업 영상 확인',
    why: '내일 수업에 써요', body: '찜질방에서 「뜨거워!」를 배우는 이야기예요. 아이들이 바로 알아듣는지 앞부분만 봐 주세요.', img: 'deopda', shape: 'tall', play: '0:15',
    acts: [{ k: 'done', label: '확인했어요', primary: true, done: '수업 영상을 확인했어요' }, { k: 'note', label: '고칠 점 적기', done: '고칠 점을 만든 사람에게 보냈어요' }] },
  { id: 'm2', co: 'LAB', rooms: ['lounge'], rank: 3, kind: '메신저 할 일', who: '김하린', due: dayFrom(2), title: '1월 반 교재 표지 고르기',
    why: '김하린 님이 맡긴 일', body: '표지 후보 둘 중 하나를 골라 주세요. 고르면 바로 인쇄를 맡겨요.', img: 'geojeol', shape: 'tall',
    acts: [{ k: 'pick', label: '표지 고르기', primary: true, done: '고른 표지를 김하린 님께 보냈어요' }, { k: 'chat', label: '대화 열기' }] },
  { id: 'b1', co: 'SYNK', rooms: ['desk'], rank: 3, kind: '표지 시안', who: '인스타그램 소식 카드', due: dayFrom(3), title: '내 정보 찾기 편 표지 고르기',
    why: '시안을 골라 주세요', body: '검색에 드러난 내 정보를 찾는 법이에요. 표지 문장이 한눈에 읽히는 쪽을 골라 주세요.', img: 'privacy', shape: 'tall',
    acts: [{ k: 'pick', label: '시안 고르기', primary: true, done: '고른 표지를 만든 사람에게 보냈어요' }, { k: 'note', label: '고칠 점 적기', done: '고칠 점을 보냈어요' }] },
  { id: 'p2', co: 'PULSE', rooms: ['pulse'], rank: 3, kind: '캐스팅', who: '봄 시즌 광고', due: dayFrom(5), title: '봄 시즌 캐스팅 후보 셋 고르기',
    why: '고르면 촬영 날짜가 잡혀요', body: '봄 시즌 광고에 나올 사람이에요. 후보 여섯 명 중 셋을 골라 주세요.', img: 'cut-03', shape: 'wide',
    acts: [{ k: 'pick', label: '후보 보기', primary: true, done: '후보를 골랐어요' }] },
];
// role은 로비 사원증(정본) 글 그대로, 내 사원증 창은 회사가 하는 일까지 풀어 쓴다(co, job)
const USER = { name: '유호', initial: '유', role: 'PATH 정착 상담 책임자', co: 'PATH', job: '정착 상담 책임자' };
const PEOPLE = [
  { id: 'u1', face: 'm03', name: '유호', co: 'PATH', team: '상담팀', role: '정착 상담 책임자', tasks: ['신입생 상담', '체류 서류'], perm: '관리자', me: true },
  { id: 'u2', face: 'f02', name: '김하린', co: 'LAB', team: '수업팀', role: '한국어 교사', tasks: ['몽골 반 수업', '자막 확인'], perm: '실무자' },
  { id: 'u3', face: 'm07', name: '이도윤', co: 'LAB', team: '콘텐츠팀', role: 'SNS 제작', tasks: ['릴스 편집', '표지'], perm: '실무자' },
  { id: 'u4', face: 'f03', name: '오세린', co: 'SHIFT', team: '강의팀', role: '기업 강사', tasks: ['기업 강의', '강의 자료'], perm: '실무자' },
  { id: 'u5', face: 'm04', name: '정민재', co: 'PULSE', team: '촬영팀', role: '촬영 감독', tasks: ['광고 촬영'], perm: '실무자' },
  { id: 'u6', face: 'f04', name: '한지우', co: 'PULSE', team: '편집팀', role: '편집자', tasks: [], perm: '실무자' },
  { id: 'u7', face: 'f01', name: '최유나', co: 'PATH', team: '상담팀', role: '유학 상담사', tasks: ['입학 서류'], perm: '실무자' },
  { id: 'u8', face: 'm02', name: '강태오', co: 'LAB', team: '운영팀', role: '', tasks: [], perm: '보기 전용' },
  { id: 'u9', name: '새 동료', co: '', team: '', role: '', tasks: [], perm: '실무자', invited: dayFrom(-2) },
];
