// 1호 책 판매 쪽 한국어 판의 글과 값.
//   SALE.release 한 값으로 출시 안내가 바뀐다. '2027-02' = 2027년 2월 정식 출시 전 사전예약, 'now' = 지금 판매 중.
//   1년 상품은 크몽에서 결제한다. 홈페이지 결제 상품이 없는 상태에서 판매처가 바뀌면 빌드를 중단한다.
import fs from 'node:fs';
import { COPY } from '../copy.mjs';

//   answersFrom은 질문에 답하고 화면 공유 날짜를 잡기 시작하는 때다. 그 전에 온 손님에게만 book-ko-words-year.json의 buy_start 한 줄이 보이고, 그때가 지나면 화면에서 저절로 걷힌다. 두 날짜는 함께 고친다.
export const SALE = Object.freeze({ release: 'now', answersFrom: '2027-01-04T00:00:00+09:00' });

/** 판매 문구. 카본이 쓴 글이다(book-ko-words.json). 사실이 바뀌면 그 파일을 고친다. */
export const T = JSON.parse(fs.readFileSync(new URL('./book-ko-words.json', import.meta.url), 'utf8'));

/** 홈페이지 결제가 첫 단추일 때 바뀌는 질문과 답(몇 번째인지 → 결제 화면에 이미 쓰는 확정 문구). 받는 법, 환불, 증빙이 크몽과 다르다. */
export const FAQ_DIRECT = Object.freeze({
  3: COPY.faq.find((x) => x.q.startsWith('12주나')),
  4: COPY.faq.find((x) => x.q.startsWith('결제하면')),
  5: { q: T.faq[5].q, a: COPY.refund },
  6: COPY.faq.find((x) => x.q.startsWith('회사 비용')),
});

/** 구성과 값은 여기 한 곳만 고친다. 첫 단추, 아래 띠, 값 칸, 검색 자료의 숫자와 값 칸의 짜임이 모두 이 표를 따라간다.
 *  kmong은 크몽 구성 이름, productId는 홈페이지 결제 상품(52주는 홈페이지 상품이 없어 늘 크몽으로 간다), sku는 검색 자료에 적을 상품 번호(없어도 된다).
 *  help는 크몽 메시지 질문 횟수, share는 화면을 함께 보는 시간이다. 기간이 다른 세 구성은 --구성표로 비교할 때만 쓴다. */
export const PLANS = Object.freeze([
  { kmong: 'STANDARD', productId: null, weeks: 52, price: 59000, help: 0 },
  { kmong: 'DELUXE', productId: null, weeks: 52, price: 99000, help: 3 },
  { kmong: 'PREMIUM', productId: null, weeks: 52, price: 199000, help: 3, share: 1 },
]);

/** 구성의 꼴. term은 기간이 다른 셋, year는 1년 하나, 질문 3회를 더한 1년, 화면 공유 1시간까지 더한 1년이다. */
export function planKind(plans) {
  const shape = plans.map((p) => `${p.weeks}/${p.help}${p.share ? `/${p.share}` : ''}`).join(' ');
  if (shape === '12/0 24/0 52/3') return 'term';
  if (shape === '52/0' || shape === '52/0 52/3' || shape === '52/0 52/3 52/3/1') return 'year';
  throw new Error(`이 구성(${shape || '없음'})에 맞는 글이 없습니다. book-ko-words.json이나 book-ko-words-year.json에 값 칸의 글을 먼저 받아 주세요`);
}

/** --구성 year와 구성표를 함께 주면 서로 맞는지 먼저 확인한다. */
export function plansFor(pack, plans = PLANS) {
  if (pack && pack !== planKind(plans)) throw new Error('--구성 year에는 1년 구성표가 필요해요');
  if (plans.some((p) => !(p.price > 0))) throw new Error('값이 비어 있는 구성이 있어요');
  return plans;
}

/** 글 속의 값 자리를 채운다. 두 번째 구성이 없으면 차액이 들어가는 줄을, 그 이름의 크몽 구성이 없으면 그 값이 들어가는 줄을 뺀다. */
function priced(words, plans) {
  const won = (n) => n.toLocaleString('ko-KR');
  const all = plans.every((p) => p.price > 0), [a, b] = plans;
  const v = all ? { 최저: won(Math.min(...plans.map((p) => p.price))), 차액: b && won(b.price - a.price), 주값: won(Math.floor(a.price / a.weeks / 10) * 10), ...Object.fromEntries(plans.map((p) => [p.kmong, won(p.price)])) } : {};
  const slot = /\{(최저|차액|주값|STANDARD|DELUXE|PREMIUM)\}/g;
  const walk = (x) => {
    if (typeof x === 'string') return [...x.matchAll(slot)].some((m) => !v[m[1]]) ? '' : x.replace(slot, (_, k) => v[k]);
    if (Array.isArray(x)) return x.map(walk);
    return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)])) : x;
  };
  return walk(words);
}

const YEAR_WORDS = JSON.parse(fs.readFileSync(new URL('./book-ko-words-year.json', import.meta.url), 'utf8'));
/** 출시 값과 구성에 맞춘 글. 사전예약이면 feb 묶음이, 1년 구성이면 book-ko-words-year.json의 글이 같은 자리의 글을 덮어쓴다. */
export function wordsFor(release, plans = PLANS) {
  if (release !== 'now' && release !== '2027-02') throw new Error(`모르는 출시 값: ${release} (now 또는 2027-02)`);
  const { faq_receive_s, ...feb } = T.feb;
  const year = planKind(plans) === 'year';
  const { faq_read, ...rest } = YEAR_WORDS;
  const out = { ...T, ...(release === 'now' ? {} : feb), ...(year ? rest : {}) };
  out.faq = T.faq.map((x, i) => (i === 4 && release !== 'now' ? { ...x, s: faq_receive_s } : i === 3 && year ? { ...x, ...faq_read } : x));
  return priced(out, plans);
}

// 기존 1년판 미리보기에서 쓰던 이름도 같은 글을 돌려준다.
export { wordsFor as yearWords };

/** 한국어 판매 쪽의 기본 짜임. */
export const YEAR = Object.freeze({
  weeks: 52,
  pic: { wide: 'hero-year-wide.webp', tall: 'hero-year-tall.webp', alt: '산호색 표지의 책과, 이번 주 글이 켜진 태블릿' },
});
export const TITLE = '실전 AI & 바이브 코딩 매뉴얼 | SYNK';
export const DESCRIPTION = YEAR_WORDS.meta_desc;

/** 단추와 칸 이름처럼 화면이 움직이는 데 쓰는 짧은 말 */
export const UI = Object.freeze({
  bookTitle: '실전 AI & 바이브 코딩 매뉴얼',
  heroAlt: '산호색 표지의 책과 52쪽, 53쪽이 펼쳐진 같은 책',
  skip: '본문으로 바로 가기',
  navLabel: '이 쪽에서 보기', navPeek: '책 속', navWeekly: '매주 업데이트', navToc: '목차와 폴더', navFaq: '자주 묻는 질문', navBuy: '가격과 구매',
  spec: [['형식', '전자책 PDF 84쪽'], ['함께 받는 것', '파일 11개가 든 AI 작업 폴더'], ['업데이트', null]],
  pageAlt: '책 {쪽}쪽. 「큰 글자로 읽기」를 누르면 같은 내용을 글로 읽을 수 있습니다.',
  pagePre: '미리보기', pageOf: '/ {수}쪽', prev: '앞쪽 보기', next: '다음 쪽 보기', readText: '큰 글자로 읽기', readPage: '책 모양으로 보기',
  week: '{년}년 {월}월 {일}일', copied: '복사했습니다', copyFail: '글을 길게 눌러 복사해 주세요',
  see: '이 장 미리보기', tocRest: '앞뒤 글과 부록',
  kitCut: '여기까지가 앞부분입니다. 전체 파일은 구매하면 받는 폴더에 들어 있습니다.',
  yearPlan: '1년, 매주 새 글', yearPlanHelp: '질문 {회}회를 더한 1년', yearPlanShare: '1시간 화면 공유를 더한 1년', yearTerms: ['수수료', '이용 기간', '결제', '지금 사면'], priceOpen: '값은 정하는 중',
  won: '원', planWeeks: '{주}주', planWhat: '업데이트', planWhatHelp: '업데이트와 질문 {회}회',
  buyKmong: '크몽에서 {구성} 고르기', buyDirect: '이 구성으로 구매하기',
  barBuy: { kmong: '크몽에서 구매', direct: '구매하기' },
  imprint: '유호 지음, SYNK 펴냄, 개정 1.3판', email: 'hello@synk.im', privacy: '개인정보 처리방침', privacyHref: '/privacy/', reader: '구매하신 분의 웹북',
});
