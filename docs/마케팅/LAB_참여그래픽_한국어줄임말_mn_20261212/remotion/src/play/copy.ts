// 화면 문구 정본 — 2026-12-12 작업 지시문의 확정 문구표 그대로(한 글자도 바꾸지 않는다). 대본은 검문/대본_mn.txt.
// 쪽수(01 / 03)는 숫자 · 기호뿐이라 문구표 밖에서 화면이 붙인다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';

export const HOOK_TITLE = 'Солонгос чатын товчлолыг та ойлгох уу?';
// 훅 칩 셋 — 화면에는 「ㅇㅋ · ㅈㅅ · ㄱㅅ」로 가운뎃점을 사이에 두고 놓인다
export const HOOK_CHIPS = ['ㅇㅋ', 'ㅈㅅ', 'ㄱㅅ'];
export const SEP = '·';

export type Reveal = { no: string; initial: string; ko: string; mn: string };
export const Q1: Reveal = { no: '01', initial: 'ㅇㅋ', ko: '오케이!', mn: 'Окей · За!' };
export const Q2: Reveal = { no: '02', initial: 'ㅈㅅ', ko: '죄송해요!', mn: 'Уучлаарай!' };

export type Opt = { n: string; ko: string; mn: string };
// Q3은 댓글 퀴즈 — 정답을 강조하지 않고 물음표를 끝까지 둔다
export const Q3 = {
  no: '03',
  ask: 'ㄱㅅ = ?',
  opts: [
    { n: '1', ko: '감사해요', mn: 'Баярлалаа' },
    { n: '2', ko: '괜찮아요', mn: 'Зүгээр ээ' },
    { n: '3', ko: '기다려요', mn: 'Хүлээгээрэй' },
  ] as Opt[],
};

export const CTA = { act: '3-р асуултын хариу: 1, 2 эсвэл 3?', chip: 'ㄱㅅ = ?', sub: 'Сэтгэгдэлд зөв дугаарыг нь бичээрэй!' };

export const PAGES = ['01 / 03', '02 / 03', '03 / 03'];
