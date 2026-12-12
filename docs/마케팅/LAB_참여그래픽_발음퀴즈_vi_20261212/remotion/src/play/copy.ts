// 화면 문구 정본 — 네온 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. Opt의 mn은 틀에서 온 이름이고 값은 이 편 언어(vi)의 뜻이다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synklab.vn';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: 'Thử thách nghe 3 giây',
  ask: 'Bạn nghe được từ nào?',
  r1: { no: '01', head: 'Hãy lắng nghe thật kỹ', opts: [{ ko: '달', mn: 'mặt trăng' }, { ko: '딸', mn: 'con gái' }, { ko: '탈', mn: 'mặt nạ' }] as Opt[], right: 1, answer: 'Đáp án đúng: 2', hint: 'đọc căng, không bật hơi' },
  r2: { no: '02', head: 'Câu này khó hơn một chút', opts: [{ ko: '불', mn: 'lửa' }, { ko: '뿔', mn: 'sừng' }, { ko: '풀', mn: 'cỏ' }] as Opt[] },
  cta: { act: 'Chọn ngay số 1, 2 hay 3!', where: 'Đáp án đúng nằm ở phần mô tả bên dưới' },
};
