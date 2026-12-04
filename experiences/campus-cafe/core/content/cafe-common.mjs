// 내용 파일들이 같이 쓰는 작은 도구.
// L(ko, en): 배울 한국어 한 줄과 그 뜻. 화면은 ko를 보이고 en을 「뜻」으로 편다.
// T(en, ko): 화면 글. 화면 언어대로 하나만 보인다.
export const L = (ko, en) => ({ ko, en });
export const T = (en, ko) => ({ en, ko });
export const N = (ko, en) => ({ ko, en, narration: true }); // 말하는 사람 없는 장면 줄

// 코치 한 줄(첫 틀림). 그 대화의 정답 덩어리를 담지 않는다(설계 13-6).
export const C = {
  level: T('On shift, every guest gets the polite ending, even someone your age.', '근무 중에는 나이와 상관없이 모든 손님께 존댓말을 써요.'),
  thing: T('Drinks, seats and receipts are not people. Only people get raised.', '음료나 자리, 영수증은 사람이 아니에요. 높이는 건 사람뿐이에요.'),
  self: T('That part is about you, so it is not raised.', '그 부분은 내 이야기라서 높이지 않아요.'),
  give: T('When you do something for a guest, use the humble word for giving.', '손님을 위해 무엇을 할 때는 나를 낮추는 말을 써요.'),
  ask: T('Here you are asking the guest to do something, not offering.', '지금은 내가 하겠다는 말이 아니라 손님께 부탁하는 말이에요.'),
  offer: T('Here you are the one doing it for the guest.', '지금은 내가 손님을 위해 하는 일이에요.'),
  count: T('People and cups are counted with different words.', '사람과 컵은 세는 말이 달라요.'),
  listen: T('Listen to the order once more.', '주문을 한 번 더 들어 보세요.'),
  eat: T('For a guest, use the honorific word for eating and drinking.', '손님께는 먹다 대신 높임 낱말을 써요.'),
  raise: T('The guest is the one doing it, so raise the guest.', '그 일을 하신 분은 손님이에요. 손님을 높여요.'),
  absent: T('Even when the professor is not here, the professor is raised.', '교수님이 자리에 안 계셔도 교수님은 높여요.'),
  friend: T('After closing, with a friend who dropped formality first, casual speech fits.', '가게 문을 닫은 뒤, 먼저 말을 놓은 친구에게는 반말이 어울려요.'),
  stay: T('On shift, stay polite even if a guest says you can relax.', '근무 중에는 손님이 편하게 하라고 하셔도 존댓말을 지켜요.'),
  notice: T('A sign for guests keeps the polite ending.', '손님께 알리는 글은 존댓말로 끝나요.'),
  form: T('An application keeps the formal written ending.', '신청서는 격식 있는 글 끝맺음을 써요.'),
};

// 오답 반응에서 자주 쓰는 되받기(손님이 내 말끝을 따라 하며 고개를 갸웃한다).
export const echo = (ko, en) => L(ko, en);
