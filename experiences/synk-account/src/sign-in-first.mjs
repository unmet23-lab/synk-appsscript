// 로그인 화면(index.html)과 돌아오는 화면(client.html)이 처음 그려질 때 보이는 글. [한국어, 영어, 몽골어]
// early.mjs가 이 줄만 가지고 먼저 뜨고, 전체 표(sign-in-words.mjs)도 이 줄을 가져다 쓴다.
export const FIRST = [
  ['SYNK ID 처음 화면', 'SYNK ID start page', 'SYNK ID-гийн эхний хуудас'],
  ['로그인 화면을 준비하고 있어요.', 'Getting the sign-in screen ready.', 'Нэвтрэх хуудсыг бэлдэж байна.'],
  ['SYNK 홈', 'SYNK home', 'SYNK нүүр хуудас'],
  ['개인정보 처리 안내', 'Privacy notice', 'Хувийн мэдээллийн нууцлал'],
  ['문의 hello@synk.im', 'Contact hello@synk.im', 'Холбоо барих: hello@synk.im'],
  ['SYNK ID 로그인', 'Sign in', 'SYNK ID-гаар нэвтрэх'],
  ['SYNK 내 홈', 'SYNK home', 'Миний SYNK нүүр хуудас'],
  ['SYNK ID로 로그인하고 기록을 이어 가요.', 'Sign in with SYNK\u00a0ID and pick up where you left off.', 'SYNK\u00a0ID-гаар нэвтэрч, зогссон газраасаа үргэлжлүүлээрэй.'],
  ['SYNK ID로 로그인한 뒤 이 화면으로 돌아와요.', 'After you sign in with SYNK ID, you will come back to this screen.', 'SYNK ID-гаар нэвтэрсний дараа энэ дэлгэц рүү буцаж ирнэ.'],
  ['로그인 상태를 확인하고 있어요.', 'Checking your sign-in.', 'Нэвтэрсэн эсэхийг шалгаж байна.'],
  ['SYNK ID 관리', 'Manage SYNK ID', 'SYNK ID-гаа удирдах'],
  ['내 홈', 'Home', 'Миний нүүр хуудас'],
  ['기본 학습', 'Basic lessons', 'Суурь хичээл'],
  ['SYNK LEVEL로 돌아가기', 'Back to SYNK LEVEL', 'SYNK LEVEL рүү буцах'],
  ['로그인과 학습 기록 연결은 따로 정해요.', 'Signing in and linking your learning records are separate choices.', 'Нэвтрэх эсэх болон сургалтын мэдээллээ холбох эсэхээ тус тусад нь сонгоно.'],
];

// 로그인한 뒤의 내 계정과 거기에 딸린 것(보기 단추, 내 반 연결, 확인 창). 이 표에 없는 화면이라 조각만 바뀌지 않게 통째로 한국어로 둔다. 전부터 영어 사전을 쓰던 /id/와 플랫폼 연결에서만, 영어일 때 그 사전(english-overlay.mjs)에 있는 글이 전처럼 바뀐다
export const ACCOUNT = '#account-profile,#account-security,#account,#world-games,#account-next,.wp-tabs,.classroom-connection,dialog';
