// 화면 시험과 눈 확인에 함께 쓰는 지어낸 장부 판(사람과 가게 이름은 모두 지어낸 것)
export const snap = (more = {}) => ({ ok: true, today: '2026-12-19', on: true, kind: { type: 'normal', known: true, rate: 0, corp: false, no: '1234567891', name: '달빛사진관' },
  now: half(), filing: null, need: '', showVat: true, cover: false, span: 6, talk: true, year: null, reading: null, last: null, unknown: [], doubts: [], tally: { total: 412, merged: 96, calc: 6, entries: 322 },
  pair: { date: '2026-10-13', name: '가족사진', g: 220000, from: [{ kind: 'card', name: '카드 매출', g: 220000 }, { kind: 'bank', name: '카드사 입금', g: 216700 }] },
  have: ['io', 'ii', 'card', 'cash', 'biz', 'bank'].map(kind => ({ kind, n: 0, from: '', to: '' })), left: 9000000, watch: false, rule: true, mail: { to: '', name: '' }, ack: null, wageMonths: [{ month: '2026-12', rate: 3, due: '2027-01-11' }, { month: '2026-11', rate: 3, due: '2026-12-10' }, { month: '2026-10', rate: 3, due: '2026-11-10' }], pays: [], taxes: [], names: [], ...more });
export const ask = (key, more = {}) => ({ key, type: 'food', title: '식당과 카페 7건', n: 7, sum: 184000, names: 5, why: '직원과 먹은 것만 부가세를 빼 줍니다.', a: ['staff', '직원 식사'], b: ['own', '내 식사'], good: 'staff', pick: '', save: 16720, ids: [], open: true, last: '2026-12-01', ...more });
export function half(more = {}) {
  return { key: '2026H2', from: '2026-07-01', to: '2026-12-31', deadline: '2027-01-25', n: 322, start: 2316000, last: '2026-12-18', cards: '2026-11', open: 12,
    vat: { out: 5120000, outG: 56320000, outN: 210, inn: 2110000, innG: 23210000, innN: 88, slipG: 36000000, slipN: 180, prepaid: 620000, preN: 1, kind: 'normal', rate: 40, percent: 1.3, credit: 468000, due: 1922000, exempt: false, over: 0 },
    asks: [ask('food'), ask('car', { type: 'car', title: '주유소 4건', sum: 240000, why: '어떤 차에 썼는지에 따라 부가세를 빼 주는지가 다릅니다.', a: ['sedan', '승용차'], b: ['van', '경차나 화물차'], good: 'van', save: 21810, pick: 'sedan', open: false }), ask('i:박모씨', { type: 'in', title: '박모씨 입금 1건', sum: 300000, why: '통장에 들어왔지만 영수증이나 세금계산서가 없습니다.', a: ['biz', '가게 매출'], b: ['own', '개인 돈'], good: 'own', save: 27270 })], ...more };
}
