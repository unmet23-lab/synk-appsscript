// 1호 책 판매 쪽 한국어 판의 글과 값.
//   SALE.release 한 값으로 출시 안내가 바뀐다. '2027-02' = 2027년 2월 정식 출시 전 사전예약, 'now' = 지금 판매 중.
//   바뀌는 줄은 첫 화면 안내, 「무엇을 언제 받나요」의 답, 값 아래 안내, 검색 자료다. 유호님이 정하시면 이 값만 바꾼다(2026-12-19 「아직」).
//   산 사람은 어느 상태에서든 기다리지 않는다. PDF는 크몽에서, 작업 폴더와 주간 글은 코드로 여는 웹북에서 바로 받는다(2026-12-19 구매자 입구).
//   어디서 사게 할지는 여기서 고르지 않는다. 웹북의 src/data/channels.json에서 direct-ko가 approved가 되면 홈페이지 결제가 첫 단추로 올라온다.
import fs from 'node:fs';
import { COPY } from '../copy.mjs';

export const SALE = Object.freeze({ release: '2027-02' });

/** 판매 문구. 카본이 쓴 글이다(book-ko-words.json). 사실이 바뀌면 그 파일을 고친다. */
export const T = JSON.parse(fs.readFileSync(new URL('./book-ko-words.json', import.meta.url), 'utf8'));

/** 출시 값에 맞춘 글. 사전예약이면 book-ko-words.json의 feb 묶음이 같은 자리의 글을 덮어쓴다. */
export function wordsFor(release) {
  if (release === 'now') return T;
  if (release !== '2027-02') throw new Error(`모르는 출시 값: ${release} (now 또는 2027-02)`);
  const { faq_receive_s, ...rest } = T.feb;
  return { ...T, ...rest, faq: T.faq.map((x, i) => (i === 4 ? { ...x, s: faq_receive_s } : x)) };
}

/** 홈페이지 결제가 첫 단추일 때 바뀌는 질문과 답(몇 번째인지 → 결제 화면에 이미 쓰는 확정 문구). 받는 법, 환불, 증빙이 크몽과 다르다. */
export const FAQ_DIRECT = Object.freeze({
  3: COPY.faq.find((x) => x.q.startsWith('12주나')),
  4: COPY.faq.find((x) => x.q.startsWith('결제하면')),
  5: { q: T.faq[5].q, a: COPY.refund },
  6: COPY.faq.find((x) => x.q.startsWith('회사 비용')),
});

/** 구성 셋. kmong은 크몽 구성 이름, productId는 홈페이지 결제 상품(52주는 홈페이지 상품이 없어 늘 크몽으로 간다). */
export const PLANS = Object.freeze([
  { kmong: 'STANDARD', productId: 'ai-manual-12w', weeks: 12, price: 39000, help: 0 },
  { kmong: 'DELUXE', productId: 'ai-manual-24w', weeks: 24, price: 59000, help: 0 },
  { kmong: 'PREMIUM', productId: null, weeks: 52, price: 99000, help: 3 },
]);

/** 매주 새 글 1년을 앞세운 짜임의 시안(2026-12-20). build.mjs --구성 year를 줄 때만 쓴다.
 *  값 둘은 유호님이 12-20에 정하셨고, 화면은 보시기 전이다. 크몽 구성과 함께 바꿔야 해서 공개본은 아직 위의 셋을 쓴다. */
export const YEAR = Object.freeze({
  weeks: 52,
  plans: [{ kmong: null, productId: null, weeks: 52, price: 59000, help: 0 }, { kmong: null, productId: null, weeks: 52, price: 99000, help: 3 }],
  pic: { wide: 'hero-year-wide.webp', tall: 'hero-year-tall.webp', alt: '산호색 표지의 책과, 이번 주 글이 켜진 태블릿' },
});
/** 시안 글. 카본이 쓴 글(book-ko-words-year.json)이 같은 이름의 지금 글을 덮는다. */
export function yearWords(release) {
  const { faq_read, ...rest } = JSON.parse(fs.readFileSync(new URL('./book-ko-words-year.json', import.meta.url), 'utf8'));
  const now = wordsFor(release);
  return { ...now, ...rest, faq: now.faq.map((x, i) => (i === 3 ? { ...x, ...faq_read } : x)) };
}

export const TITLE = '실전 AI & 바이브 코딩 매뉴얼 | SYNK';
export const DESCRIPTION = T.meta_desc;

/** 단추와 칸 이름처럼 화면이 움직이는 데 쓰는 짧은 말 */
export const UI = Object.freeze({
  bookTitle: '실전 AI & 바이브 코딩 매뉴얼',
  heroAlt: '산호색 표지의 책과 52쪽, 53쪽이 펼쳐진 같은 책',
  skip: '본문으로 바로 가기',
  navLabel: '이 쪽에서 보기', navPeek: '책 속', navWeekly: '매주 업데이트', navToc: '목차와 폴더', navFaq: '자주 묻는 질문', navBuy: '구성과 값',
  spec: [['형식', '전자책 PDF 84쪽'], ['함께 받는 것', 'AI 작업 폴더 11종'], ['업데이트', null]],
  pageAlt: '책 {쪽}쪽. 「큰 글자로 읽기」를 누르면 같은 내용을 글로 읽을 수 있습니다.',
  pagePre: '미리보기', pageOf: '/ {수}쪽', prev: '앞쪽 보기', next: '다음 쪽 보기', readText: '큰 글자로 읽기', readPage: '책 모양으로 보기',
  week: '{년}년 {월}월 {일}일', copied: '복사했습니다', copyFail: '글을 길게 눌러 복사해 주세요',
  see: '이 장 미리보기', tocRest: '앞뒤 글과 부록',
  kitCut: '여기까지가 앞부분입니다. 전체 파일은 구매하면 받는 폴더에 들어 있습니다.',
  yearPlan: '1년, 매주 새 글', yearPlanHelp: '질문 {회}회를 더한 1년', yearTerms: ['수수료', '이용 기간', '결제', '지금 사면'],
  won: '원', planWeeks: '{주}주', planWhat: '업데이트', planWhatHelp: '업데이트와 질문 {회}회',
  buyKmong: '크몽에서 {구성} 고르기', buyDirect: '이 구성으로 구매하기',
  barPrice: '39,000원부터', barForm: '전자책 PDF 84쪽', barBuy: { kmong: '크몽에서 구매', direct: '구매하기' },
  imprint: '유호 지음, SYNK 펴냄, 개정 1.3판', email: 'hello@synk.im', privacy: '개인정보 처리방침', privacyHref: '/privacy/', reader: '구매하신 분의 웹북',
});
