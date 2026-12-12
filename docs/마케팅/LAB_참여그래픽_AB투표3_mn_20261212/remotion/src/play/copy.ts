// 화면 문구 정본 — 확정 문구표(2026-12-12 작업 지시문). 한 글자도 바꾸지 않는다.
// A · B는 끝 장면 예시(Жишээ нь: A · B · B)와 같은 라틴 글자다. VS · 쪽수는 기호라 화면이 붙인다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const VS = 'VS';
export const A = 'A';
export const B = 'B';

export type Choice = { badge: string; ko: string; mn: string };
export type RoundCopy = { title: string; a: Choice; b: Choice };

export const ROUNDS: RoundCopy[] = [
  {
    title: '01 · Солонгос хоол',
    a: { badge: A, ko: '떡볶이', mn: 'халуун ногоотой зууш' },
    b: { badge: B, ko: '삼겹살', mn: 'шарсан мах' },
  },
  {
    title: '02 · Сөүлийн улирал',
    a: { badge: A, ko: '눈 오는 서울', mn: 'өвлийн цас' },
    b: { badge: B, ko: '벚꽃 서울', mn: 'хаврын интоорын цэцэг' },
  },
  {
    title: '03 · Аяллын хэв маяг',
    a: { badge: A, ko: '혼자 여행', mn: 'ганцаараа аялах' },
    b: { badge: B, ko: '친구와 여행', mn: 'найзтайгаа аялах' },
  },
];

export const HOOK = {
  title: 'Солонгосын тухай сонголт 3',
  sub: 'Та алийг нь сонгох вэ?',
} as const;

export const CTA = {
  act: 'Гурван сонголтоо сэтгэгдэлд бичээрэй!',
  ex: 'Жишээ нь: A · B · B',
  // 라운드 번호와 두 보기(문구표의 한국어 그대로)를 줄마다 나란히 보인다
  summary: ROUNDS.map((r, k) => ({ no: `0${k + 1}`, a: r.a.ko, b: r.b.ko })),
} as const;

export const COVER = { title: HOOK.title, pick: ROUNDS[0], answer: CTA.ex } as const;
