// 화면 문구 정본 — 몽골어 세 겹 검수(2026-12-14)를 거친 글. 한 글자도 바꾸지 않는다.
export type Icon = 'sky' | 'sea' | 'star' | 'leaf';
export type Pick = { mn: string; ko: string; mean: string; icon?: Icon };
// parts: 표(ROWS1 · ROWS2)에서 고른 두 줄 번호 — 달 → 성, 날 → 이름
export type Example = { eq: string; ko: string; mean: string; icon: Icon; parts: readonly [number, number] };
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Монгол нэр шиг утгатай солонгос нэрээ олоорой';
export const SUB = 'Төрсөн сар + Төрсөн өдөр';
export const CHIPS: readonly [readonly string[], readonly string[]] = [['김', '이', '박', '정'], ['하늘', '바다', '한별', '가을']];
export const HOOK_CARD = { eq: '2-р сарын 20', ko: '김한별', mean: 'Том од' };
export const STEP1 = '1. Төрсөн сар = Овог';
export const ROWS1: Pick[] = [
  { mn: '1–3-р сар', ko: '김', mean: 'Ким' }, { mn: '4–6-р сар', ko: '이', mean: 'И' },
  { mn: '7–9-р сар', ko: '박', mean: 'Пак' }, { mn: '10–12-р сар', ko: '정', mean: 'Жон' },
];
export const STEP2 = '2. Төрсөн өдөр = Нэр';
export const ROWS2: Pick[] = [
  { mn: '1–8-нд', ko: '하늘', mean: 'Ханыл · Тэнгэр', icon: 'sky' }, { mn: '9–16-нд', ko: '바다', mean: 'Пада · Далай', icon: 'sea' },
  { mn: '17–24-нд', ko: '한별', mean: 'Ханбёл · Том од', icon: 'star' }, { mn: '25–31-нд', ko: '가을', mean: 'Каыл · Намар', icon: 'leaf' },
];
export const EX1: Example = { eq: '2-р сарын 20', ko: '김한별', mean: 'Ким Ханбёл · Том од', icon: 'star', parts: [0, 2] };
export const EX2: Example = { eq: '11-р сарын 3', ko: '정하늘', mean: 'Жон Ханыл · Тэнгэр', icon: 'sky', parts: [3, 0] };
export const CTA = { act: 'Танд ямар солонгос нэр гарсан бэ? Сэтгэгдэлд бичээрэй!', badges: ['김한별', '정하늘'], sub: 'Найзынхаа төрсөн өдрөөр ч бас үзээрэй!' } as const;
