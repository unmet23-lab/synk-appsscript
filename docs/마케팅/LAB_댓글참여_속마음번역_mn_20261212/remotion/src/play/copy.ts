// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Card = { no: string; ko: string; read: string; lit: string; real: string };

const BRAND = 'SYNK LAB';
export const TITLE = 'Солонгос хүний үгийн цаад утга';
export const SUB = 'Хэлсэн үг ба жинхэнэ утга';
export const C1: Card = { no: '01', ko: '다음에 밥 한번 먹어요!', read: 'Даымэ баб ханбон могоёо', lit: 'Дараа хамт хоол идье!', real: 'Жинхэнэ утга: Эелдэг салах ёс' };
export const C2: Card = { no: '02', ko: '괜찮아요!', read: 'Квэнчанаёо', lit: 'Зүгээр ээ!', real: 'Ихэнхдээ: Эелдгээр татгалзах үг' };
export const CTA = { ask: 'Солонгос хүнээс сонсоод эргэлзсэн үг бий юү?', act: 'Сэтгэгдэлд бичээрэй — дараагийн дугаарт тайлбарлая!' };
export const HANDLE = '@synk.mn';
export { BRAND };
